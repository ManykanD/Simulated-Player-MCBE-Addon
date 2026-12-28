// BotInventoryViewer.js
// Chest-style inventory viewer for Simulated Players.
//
// Adapted from r4isen1920/InvSee (MIT license: keep the original copyright/license text with this file).
//
// One invisible follower entity ("spui:inventory_follower") follows each bot.
// It owns a 54-slot container that mirrors the bot's real inventory, hotbar and
// equipment. The player presses Interact on the bot (the follower is a little
// larger than the player hitbox, so the click lands on it) and the game opens
// the chest screen directly. Nobody sits or rides.
//
// Scripts cannot open a container screen for a player. The "Show Inventory"
// menus therefore prepare the follower and tell the player to use Interact.
//
// The container is a mirror view of the bot: changes in either direction are
// written back to the bot's real inventory/equipment.

import {
    world, system, DimensionTypes,
    EntityComponentTypes, EquipmentSlot, ItemComponentTypes,
} from '@minecraft/server';
import { invalidatePlayerInventoryById } from '../inventory/PlayerInventoryCache.js';
import { ArtificialPlayer } from '../classes/ArtificialPlayer.js';

/* ---------------------------------------------------------------------- *
 *  Config: must match the entity / animation / UI files in this pack
 * ---------------------------------------------------------------------- */

const LEGACY_PROJECTOR_ENTITY = 'spui:inventory';
const FOLLOWER_ENTITY = 'spui:inventory_follower';
const PROJECTOR_TAG = 'spui';
const CONTAINER_PREFIX = '_spui:inventory:';
const ADMIN_TOOL = 'spui:admin_tool';

const POLL_PERIOD = 10;         // ticks between full re-reads of the bot while nobody looks
const VIEWER_PUSH_PERIOD = 2;   // ticks between follower reads while a player has the screen open
const FOLLOW_CHECK_PERIOD = 4;  // ticks between follow/teleport checks per bot
const HEARTBEAT_PERIOD = 40;    // ticks between abandoned-viewer checks
const ORPHAN_SWEEP_PERIOD = 200;// ticks between orphan entity sweeps
const SPAWN_RETRY_DELAY = 100;  // ticks to wait after a failed follower spawn
const FOLLOW_DISTANCE = 2.0;    // teleport the follower only when it lags this far behind

/* ---------------------------------------------------------------------- *
 *  Slot layout (matches the UI: 0-26 main, 27-35 hotbar, 45-49 equipment)
 * ---------------------------------------------------------------------- */

const PROJECTOR_SIZE = 54;
const PLAYER_SIZE = 36;
const HOTBAR = 9;
const EQUIPMENT_COUNT = 5;
const MIRROR_SIZE = PLAYER_SIZE + EQUIPMENT_COUNT;
const MAIN_SIZE = PLAYER_SIZE - HOTBAR;
const EQUIPMENT_BASE = 45;

// mirror indices 36-40
const EQUIPMENT_ORDER = [
    EquipmentSlot.Head,
    EquipmentSlot.Chest,
    EquipmentSlot.Legs,
    EquipmentSlot.Feet,
    EquipmentSlot.Offhand,
];

function toProjector(mirrorIndex) {
    if (mirrorIndex < HOTBAR) return MAIN_SIZE + mirrorIndex;
    if (mirrorIndex < PLAYER_SIZE) return mirrorIndex - HOTBAR;
    return EQUIPMENT_BASE + (mirrorIndex - PLAYER_SIZE);
}

function toMirror(projectorSlot) {
    if (projectorSlot < MAIN_SIZE) return projectorSlot + HOTBAR;
    if (projectorSlot < PLAYER_SIZE) return projectorSlot - MAIN_SIZE;
    if (projectorSlot >= EQUIPMENT_BASE && projectorSlot < EQUIPMENT_BASE + EQUIPMENT_COUNT) {
        return PLAYER_SIZE + (projectorSlot - EQUIPMENT_BASE);
    }
    return undefined;
}

// Slots the UI never draws: anything quick-moved there would vanish, so it gets returned.
const UNMAPPED_SLOTS = [];
for (let slot = 0; slot < PROJECTOR_SIZE; slot++) {
    if (toMirror(slot) === undefined) UNMAPPED_SLOTS.push(slot);
}

/* ---------------------------------------------------------------------- *
 *  Helpers
 * ---------------------------------------------------------------------- */

/** isValid is a property in newer API versions and a method in older ones. */
function valid(x) {
    if (!x) return false;
    try {
        const v = x.isValid;
        return typeof v === 'function' ? Boolean(x.isValid()) : Boolean(v);
    } catch {
        return false;
    }
}

/** A live, connected ArtificialPlayer wrapper (not dead or despawning). */
function validBot(bot) {
    if (!bot) return false;
    try {
        return bot.isValid === true && bot.isDead !== true;
    } catch {
        return false;
    }
}

/** Safe entity id read: removed entities throw on property access. */
function safeId(entity) {
    if (!entity) return undefined;
    try { return entity.id; } catch { return undefined; }
}

/** Stable per-bot phase so polls and follow checks do not bunch on one tick. */
function phaseOf(id, mod) {
    const text = String(id ?? '');
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(hash) % mod;
}

/** String that changes whenever anything visible about a stack changes. */
function fingerprint(item) {
    if (!item) return '';
    const damage = item.getComponent(ItemComponentTypes.Durability)?.damage ?? 0;
    const enchantable = item.getComponent(ItemComponentTypes.Enchantable);
    const enchantments = enchantable
        ? enchantable.getEnchantments().map((e) => `${e.type.id}${e.level}`).sort().join('+')
        : '';
    return [item.typeId, item.amount, damage, item.nameTag ?? '', item.getLore().join('\n'), enchantments].join('|');
}

/** True while any real player holds a stack on the container cursor. */
function anyPlayerHoldingCursor() {
    for (const player of world.getAllPlayers()) {
        try {
            if (player.hasTag('spui:player')) continue;
        } catch { continue; }
        if (isHolding(player)) return true;
    }
    return false;
}

// Only scanned when a player actually has a follower chest open.
let cursorCheckTick = -1;
let anyoneHoldingCursor = false;
function isAnyoneHoldingCursor(tick) {
    if (cursorCheckTick !== tick) {
        cursorCheckTick = tick;
        anyoneHoldingCursor = anyPlayerHoldingCursor();
    }
    return anyoneHoldingCursor;
}

/* ---------------------------------------------------------------------- *
 *  Cursor handling (a stack "in hand" lives in no container)
 * ---------------------------------------------------------------------- */

function cursorOf(player) {
    if (!valid(player)) return undefined;
    return player.getComponent(EntityComponentTypes.CursorInventory);
}

/** Always undefined on touch controls, which have no cursor. */
function peekCursor(player) {
    try {
        return cursorOf(player)?.item;
    } catch {
        return undefined;
    }
}

const isHolding = (player) => peekCursor(player) !== undefined;

/** Places the held stack somewhere before clearing it, so a failure duplicates rather than deletes. */
function reclaimCursor(player, destination, dimension, location) {
    const cursor = cursorOf(player);
    const held = peekCursor(player);
    if (!cursor || !held) return false;
    try {
        const leftover = destination.addItem(held);
        if (leftover) dimension.spawnItem(leftover, location);
        cursor.clear();
        return true;
    } catch (e) {
        console.warn(`[BotInventoryViewer] Failed to reclaim cursor stack: ${e}`);
        return false;
    }
}

/* ---------------------------------------------------------------------- *
 *  Follower view (always-on container that follows the Simulated Player)
 * ---------------------------------------------------------------------- */

class FollowerView {
    constructor(watch, entity) {
        this.watch = watch;
        this.entity = entity;
        /** Fingerprint each slot really shows, or '' when the follower refused it. */
        this.shown = new Array(MIRROR_SIZE).fill('');
        /** Players that interacted with this follower, used to settle cursor stacks. */
        this.viewers = new Set();
        /** Cached container component: getComponent was called once per slot read. */
        this._container = undefined;
    }

    get targetId() { return this.watch.targetId; }

    get valid() {
        if (valid(this.entity) && validBot(this.watch.target)) return true;
        this._container = undefined;
        return false;
    }

    get container() {
        if (!valid(this.entity)) {
            this._container = undefined;
            return undefined;
        }
        if (this._container) return this._container;
        try {
            this._container = this.entity.getComponent(EntityComponentTypes.Inventory)?.container;
        } catch {
            this._container = undefined;
        }
        return this._container;
    }

    hasViewer() { return this.viewers.size > 0; }

    readSlot(mirrorIndex) {
        try {
            return this.container?.getItem(toProjector(mirrorIndex));
        } catch {
            return undefined;
        }
    }

    writeSlot(mirrorIndex, item) {
        const container = this.container;
        if (!container) return false;
        try {
            container.setItem(toProjector(mirrorIndex), item);
            this.shown[mirrorIndex] = fingerprint(item);
            return true;
        } catch {
            this.shown[mirrorIndex] = '';
            return false;
        }
    }

    dropRefused(item) {
        const bot = this.watch.target;
        try {
            if (validBot(bot)) bot.dimension.spawnItem(item, bot.location);
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to drop refused item: ${e}`);
        }
    }

    reclaimUnmappedSlots() {
        const container = this.container;
        if (!container) return;
        const receiver = [...this.viewers].find((player) => valid(player));
        let receiverContainer;
        try {
            receiverContainer = receiver?.getComponent(EntityComponentTypes.Inventory)?.container;
        } catch {
            receiverContainer = undefined;
        }
        for (const slot of UNMAPPED_SLOTS) {
            let stray;
            try {
                stray = container.getItem(slot);
            } catch { continue; }
            if (!stray) continue;
            try {
                if (receiver && receiverContainer) {
                    const leftover = receiverContainer.addItem(stray);
                    if (leftover) receiver.dimension.spawnItem(leftover, receiver.location);
                } else {
                    const bot = this.watch.target;
                    if (validBot(bot)) bot.dimension.spawnItem(stray, bot.location);
                }
                container.setItem(slot, undefined);
            } catch (e) {
                console.warn(`[BotInventoryViewer] Failed to reclaim stray item: ${e}`);
            }
        }
    }

    dispose() {
        try {
            if (valid(this.entity)) this.entity.remove();
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to dispose follower: ${e}`);
        }
    }
}

/* ---------------------------------------------------------------------- *
 *  One bot: its follower container and the mirror
 * ---------------------------------------------------------------------- */

class TargetWatch {
    constructor(bot) {
        this.target = bot;
        this.follower = null;
        this.mirror = new Array(MIRROR_SIZE).fill('');
        this.dirty = true;
        this._nextSpawnAttempt = 0;
        this.phase = phaseOf(this.targetId, POLL_PERIOD);
        this.followPhase = phaseOf(this.targetId, FOLLOW_CHECK_PERIOD);
        this.lastForwardWarn = -Infinity;
    }

    get targetId() {
        try { return this.target.id; } catch { return undefined; }
    }

    markDirty() { this.dirty = true; }

    /** Spawn the follower if it is missing, then fill it from the bot. */
    ensureFollower() {
        if (this.follower && valid(this.follower.entity)) return this.follower;
        if (this.follower) this.dropFollower();
        if (!validBot(this.target)) return null;
        const now = system.currentTick ?? 0;
        if (now < this._nextSpawnAttempt) return null;
        try {
            const bot = this.target;
            const entity = bot.dimension.spawnEntity(FOLLOWER_ENTITY, bot.location);
            if (!entity) return null;
            entity.addTag(PROJECTOR_TAG);
            entity.nameTag = `${CONTAINER_PREFIX}${bot.name}`;
            const view = new FollowerView(this, entity);
            this.follower = view;
            this._nextSpawnAttempt = 0;
            followerByEntityId.set(entity.id, view);
            this.primeFromTarget();
            return view;
        } catch (e) {
            // The bot may be in an unloaded chunk: retry later without log spam.
            this._nextSpawnAttempt = now + SPAWN_RETRY_DELAY;
            if (now - (this._lastSpawnWarn ?? -Infinity) >= 200) {
                this._lastSpawnWarn = now;
                console.warn(`[BotInventoryViewer] Failed to spawn follower (is "${FOLLOWER_ENTITY}" installed?): ${e}`);
            }
            return null;
        }
    }

    /** Keep the follower near the bot (same spot, same dimension). */
    followBot() {
        if (!validBot(this.target)) return;
        if (!this.follower || !valid(this.follower.entity)) this.ensureFollower();
        const entity = this.follower?.entity;
        if (!valid(entity)) return;
        try {
            const bot = this.target;
            const location = bot.location;
            const dimension = bot.dimension;
            if (!location || !dimension) return;
            if (entity.dimension?.id !== dimension.id) {
                entity.teleport(location, { dimension });
                return;
            }
            const current = entity.location;
            const moved = !current ||
                Math.abs(current.x - location.x) > FOLLOW_DISTANCE ||
                Math.abs(current.y - location.y) > FOLLOW_DISTANCE ||
                Math.abs(current.z - location.z) > FOLLOW_DISTANCE;
            if (moved) entity.teleport(location);
        } catch { /* entity or bot mid-change */ }
    }

    dropFollower() {
        const view = this.follower;
        this.follower = null;
        if (!view) return;
        followerByEntityId.delete(view.entity?.id);
        view.viewers.clear();
        view.dispose();
    }

    /** A stack on any cursor is in no container; committing during that window turns a drag into a deletion. */
    isTransactionPending(tick) {
        const viewers = this.follower?.viewers;
        if (!viewers?.size) return false;
        for (const player of viewers) {
            if (isHolding(player)) return true;
        }
        return isAnyoneHoldingCursor(tick);
    }

    tick(tick) {
        const follower = this.follower;
        const hasViewer = follower?.hasViewer?.() === true;
        const pollTick = (tick + this.phase) % POLL_PERIOD === 0;
        // Nobody is looking and this is not this bot's poll tick: do no work.
        if (!hasViewer && !pollTick) return;
        if (!validBot(this.target)) return;
        if (this.isTransactionPending(tick)) return;

        if (!hasViewer) {
            this.dirty = false;
            if (follower?.valid) this.pull();
            return;
        }
        if (!follower?.valid) return;

        if (this.dirty) {
            this.dirty = false;
            this.pull();
        }
        if (tick % VIEWER_PUSH_PERIOD === 0) {
            this.push(follower);
            if (tick % 20 === 0) follower.reclaimUnmappedSlots();
        }
    }

    /** The bot is authoritative: fan every changed slot out to the follower. */
    pull() {
        const container = this.targetContainer;
        const equippable = this.targetEquippable;
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i, container, equippable);
            const fp = fingerprint(item);
            if (fp === this.mirror[i]) continue;
            this.mirror[i] = fp;
            const view = this.follower;
            if (view?.valid) view.writeSlot(i, item);
        }
    }

    /** Read the bot right now and write changed slots to the follower. */
    refreshFromTarget() {
        if (!validBot(this.target)) return;
        this.pull();
    }

    /** Fill the follower from the bot and reset the mirror to match. */
    primeFromTarget() {
        const container = this.targetContainer;
        const equippable = this.targetEquippable;
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i, container, equippable);
            this.mirror[i] = fingerprint(item);
            const view = this.follower;
            if (view?.valid) view.writeSlot(i, item);
        }
    }

    /** The viewer is authoritative for slots they changed: write through to the bot. */
    push(view) {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = view.readSlot(i);
            const fp = fingerprint(item);
            if (fp === this.mirror[i]) continue;

            // An empty viewer slot means "the viewer took it" only if the slot was
            // actually shown. When the container never held that stack, an empty
            // slot is a failed projection, and clearing the bot would delete it.
            if (item === undefined && this.mirror[i] !== '' && view.shown[i] !== this.mirror[i]) {
                this.markDirty();
                continue;
            }

            if (!this.writeTarget(i, item)) {
                this.reject(view, i, item);
                continue;
            }
            this.mirror[i] = fp;
        }
    }

    /** Restores a slot the bot would not accept (e.g., a chestplate on the legs slot). */
    reject(view, index, item) {
        const current = this.readTarget(index);
        this.mirror[index] = fingerprint(current);
        view.writeSlot(index, current);
        if (item) view.dropRefused(item);
    }

    /** True when a held stack matches a mirror entry the container no longer holds (lifted from the bot). */
    claimsFromTarget(view, held) {
        const fp = fingerprint(held);
        for (let i = 0; i < MIRROR_SIZE; i++) {
            if (this.mirror[i] !== fp) continue;
            if (view.readSlot(i) === undefined) return true;
        }
        return false;
    }

    get targetContainer() {
        if (!validBot(this.target)) return undefined;
        try { return this.target.inventory; } catch { return undefined; }
    }

    get targetEquippable() {
        if (!validBot(this.target)) return undefined;
        try { return this.target.equippable; } catch { return undefined; }
    }

    readTarget(index, container = undefined, equippable = undefined) {
        if (!validBot(this.target)) return undefined;
        if (index < PLAYER_SIZE) {
            const c = container ?? this.targetContainer;
            try { return c?.getItem(index); } catch { return undefined; }
        }
        const slot = EQUIPMENT_ORDER[index - PLAYER_SIZE];
        if (!slot) return undefined;
        const eq = equippable ?? this.targetEquippable;
        try { return eq?.getEquipment(slot); } catch { return undefined; }
    }

    /** False when the bot refuses the stack. */
    writeTarget(index, item) {
        if (!validBot(this.target)) return false;
        if (index < PLAYER_SIZE) {
            const container = this.targetContainer;
            if (!container) return false;
            try {
                container.setItem(index, item);
            } catch {
                return false;
            }
            invalidatePlayerInventoryById(this.targetId);
            return true;
        }
        const slot = EQUIPMENT_ORDER[index - PLAYER_SIZE];
        if (!slot) return false;
        try {
            return this.target.equippable?.setEquipment(slot, item) ?? false;
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to equip ${this.target.name}: ${e}`);
            return false;
        }
    }
}

/* ---------------------------------------------------------------------- *
 *  Session bookkeeping
 * ---------------------------------------------------------------------- */

const watches = new Map();            // bot wrapper -> TargetWatch
const followerByEntityId = new Map(); // follower entity id -> FollowerView

function getWatch(bot) {
    let watch = watches.get(bot);
    if (!watch) {
        watch = new TargetWatch(bot);
        watches.set(bot, watch);
    }
    return watch;
}

/**
 * Prepare the bot's inventory follower for viewing.
 * Scripts cannot open a container screen, so this makes sure the follower is
 * spawned, synced and ready, then tells the player to use Interact on the bot.
 * @param {import('@minecraft/server').Player} viewer
 * @param {ArtificialPlayer} bot
 * @returns {boolean} false if the follower could not be prepared (check the content log)
 */
export function openBotInventory(viewer, bot) {
    if (!bot || !validBot(bot)) return false;
    if (!valid(viewer)) return false;

    const watch = getWatch(bot);
    watch.ensureFollower();
    watch.markDirty();
    watch.refreshFromTarget();
    if (!hasInventoryFollower(bot)) return false;

    let sameDimension = false;
    try { sameDimension = viewer.dimension?.id === bot.dimension?.id; } catch { sameDimension = false; }
    if (!sameDimension) {
        try {
            viewer.sendMessage(`§e${bot.name} is in another dimension. Tap Interact on it to open its inventory.`);
        } catch { /* viewer left */ }
        return true;
    }

    try {
        viewer.onScreenDisplay.setActionBar(`§eInteract§r with §f${bot.name}§r to open its inventory.`);
    } catch { /* viewer left */ }
    return true;
}

/** Kept for compatibility: no seated view exists anymore. */
export function closeBotInventory() { /* nothing to close */ }

/** Kept for compatibility: no seated view exists anymore. */
export function closeAllInventoryViews() { /* nothing to close */ }

/**
 * The simulated player that owns an inventory follower entity, if any.
 * @param {import('@minecraft/server').Entity | string} target
 */
export function getFollowerBot(target) {
    if (!target) return undefined;
    const id = typeof target === 'string' ? target : target.id;
    const view = followerByEntityId.get(id);
    if (!view) return undefined;
    const bot = view.watch?.target;
    return validBot(bot) ? bot : undefined;
}

/** True when a follower entity for this bot is alive and following it. */
export function hasInventoryFollower(bot) {
    const watch = watches.get(bot);
    return Boolean(watch?.follower && valid(watch.follower.entity));
}

/** A player closed the follower container: commit pending edits and settle a held stack. */
function onFollowerContainerClosed(view) {
    if (!view) return;
    let closedHolder = null;
    for (const viewer of view.viewers) {
        if (valid(viewer) && isHolding(viewer)) { closedHolder = viewer; break; }
    }
    if (closedHolder) {
        settleFollowerViewer(view, closedHolder);
        view.viewers.delete(closedHolder);
        return;
    }
    if (view.valid) {
        const watch = view.watch;
        if (validBot(watch.target)) watch.push(view);
        view.reclaimUnmappedSlots();
    }
    view.viewers.clear();
}

function settleFollowerViewer(view, player) {
    const watch = view.watch;
    if (!view.valid || !valid(player) || !watch || !validBot(watch.target)) return;

    const held = peekCursor(player);
    const belongsToTarget = held ? watch.claimsFromTarget(view, held) : false;

    watch.push(view);
    view.reclaimUnmappedSlots();
    if (!held) return;

    if (belongsToTarget) {
        const targetContainer = watch.targetContainer;
        if (targetContainer) {
            if (reclaimCursor(player, targetContainer, watch.target.dimension, watch.target.location)) {
                invalidatePlayerInventoryById(watch.target.id);
            }
            watch.markDirty();
            return;
        }
    }
    const viewerContainer = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (viewerContainer) reclaimCursor(player, viewerContainer, player.dimension, player.location);
}

/** Remove follower entities nobody owns, plus old seated projectors. */
function sweepOrphans() {
    for (const dim of DimensionTypes.getAll()) {
        let dimension;
        try {
            dimension = world.getDimension(dim.typeId);
        } catch {
            continue;
        }
        for (const type of [LEGACY_PROJECTOR_ENTITY, FOLLOWER_ENTITY]) {
            let entities;
            try {
                entities = dimension.getEntities({ type, tags: [PROJECTOR_TAG] });
            } catch {
                continue;
            }
            for (const entity of entities) {
                const owned = type === FOLLOWER_ENTITY && followerByEntityId.has(entity.id);
                if (!owned) {
                    try { entity.remove(); } catch { /* already gone */ }
                }
            }
        }
    }
}

/* ---------------------------------------------------------------------- *
 *  Wiring (runs once, when this module is imported)
 * ---------------------------------------------------------------------- */

let tickCount = 0;

system.runInterval(() => {
    tickCount++;
    const tick = system.currentTick ?? tickCount;

    const liveBots = new Set();
    for (const bot of ArtificialPlayer.getAll()) {
        if (!validBot(bot)) continue;
        liveBots.add(bot);

        const watch = getWatch(bot);
        if ((tickCount + watch.followPhase) % FOLLOW_CHECK_PERIOD === 0) {
            watch.ensureFollower();
            watch.followBot();
        }
        watch.tick(tickCount);
    }

    // Drop watches for bots that disconnected, died or were removed.
    for (const [bot, watch] of [...watches]) {
        if (liveBots.has(bot)) continue;
        watch.dropFollower();
        watches.delete(bot);
    }

    if (tickCount % HEARTBEAT_PERIOD === 0) {
        for (const view of [...followerByEntityId.values()]) {
            for (const viewer of [...view.viewers]) {
                if (!valid(viewer)) view.viewers.delete(viewer);
            }
        }
    }
    if (tickCount % ORPHAN_SWEEP_PERIOD === 0) sweepOrphans();
}, 1);

world.afterEvents.playerInventoryItemChange.subscribe((event) => {
    const playerId = event.player?.id;
    if (!playerId) return;
    for (const watch of watches.values()) {
        if (watch.targetId === playerId) watch.markDirty();
    }
});

world.afterEvents.playerInteractWithEntity.subscribe((event) => {
    const player = event.player;
    const target = event.target;
    if (!valid(player) || !target) return;
    const view = followerByEntityId.get(target.id);
    if (!view) return;
    try {
        if (player.hasTag('spui:player')) return;
    } catch { return; }
    if (event.itemStack?.typeId === ADMIN_TOOL || event.beforeItemStack?.typeId === ADMIN_TOOL) return;
    view.viewers.add(player);
    view.watch.markDirty();
    // Make sure the container already shows the bot's current items when it opens.
    try { view.watch.refreshFromTarget(); } catch { /* target mid-change */ }
});

world.afterEvents.entityContainerClosed.subscribe((event) => {
    const entity = event.entity;
    if (!entity) return;
    const view = followerByEntityId.get(entity.id);
    if (view) system.run(() => onFollowerContainerClosed(view));
});

world.afterEvents.entityRemove.subscribe((event) => {
    const view = followerByEntityId.get(event.removedEntityId);
    if (!view) return;
    followerByEntityId.delete(event.removedEntityId);
    if (view.watch?.follower === view) view.watch.follower = null;
    view.viewers.clear();
});

world.afterEvents.playerLeave.subscribe((event) => {
    for (const view of followerByEntityId.values()) {
        for (const viewer of [...view.viewers]) {
            if (viewer.id === event.playerId) view.viewers.delete(viewer);
        }
    }
});

world.afterEvents.playerDimensionChange.subscribe((event) => {
    const player = event.player;
    if (!player) return;
    for (const view of followerByEntityId.values()) {
        if (view.viewers.delete(player)) {
            system.run(() => {
                if (!view.valid) return;
                const watch = view.watch;
                if (validBot(watch.target)) watch.push(view);
                view.reclaimUnmappedSlots();
            });
        }
    }
});

// The follower hitbox is slightly larger than the bot's, so attacks and arrows
// can land on the follower. Forward that damage to the real Simulated Player so
// health, armor, death messages, retaliation and the hit reaction still work.
// The follower has high health and is healed after every hit; it is only a view.
//
// Arrows are destroyed on impact, so the projectile entity is often already gone
// when the hurt event runs. Never pass damagingProjectile to applyDamage: record
// the shooter at projectile hit time and apply the damage through the shooter.
const FORWARDED_CAUSES = new Set(['entityAttack', 'projectile', 'entityExplosion']);
const PROJECTILE_MEMORY_TICKS = 200;
const projectileShooters = new Map(); // projectile id -> { shooterId, tick }

function rememberProjectileShooter(projectile, shooter) {
    const projectileId = safeId(projectile);
    const shooterId = safeId(shooter);
    if (!projectileId || !shooterId) return;
    const now = system.currentTick ?? 0;
    projectileShooters.set(projectileId, { shooterId, tick: now });
    if (projectileShooters.size > 64) {
        for (const [id, info] of projectileShooters) {
            if (now - info.tick > PROJECTILE_MEMORY_TICKS) projectileShooters.delete(id);
        }
    }
}

world.afterEvents.projectileHitEntity.subscribe((event) => {
    try {
        if (event.source) rememberProjectileShooter(event.projectile, event.source);
    } catch { /* projectile gone */ }
});

world.afterEvents.entityHurt.subscribe((event) => {
    const hurt = event.hurtEntity;
    const hurtId = safeId(hurt);
    if (!hurtId) return;
    const view = followerByEntityId.get(hurtId);
    if (!view) return;

    try {
        const health = hurt.getComponent('minecraft:health');
        if (health) health.setCurrentValue(health.effectiveMax);
    } catch { /* follower gone */ }

    const watch = view.watch;
    const bot = watch?.target;
    if (!validBot(bot)) return;

    const source = event.damageSource;
    if (!source || !FORWARDED_CAUSES.has(source.cause)) return;

    let attacker;
    let projectile;
    try { attacker = source.damagingEntity; } catch { attacker = undefined; }
    try { projectile = source.damagingProjectile; } catch { projectile = undefined; }

    const attackerId = safeId(attacker);
    const projectileId = safeId(projectile);
    const botId = safeId(bot.id);

    // Find the real shooter. The recorded shooter survives the arrow's removal.
    let shooter;
    let shooterId;
    if (projectileId) {
        const remembered = projectileShooters.get(projectileId);
        if (remembered) {
            shooterId = remembered.shooterId;
            projectileShooters.delete(projectileId);
        }
    }
    if (attackerId && attackerId !== projectileId && attackerId !== hurtId) {
        shooter = attacker;
        if (!shooterId) shooterId = attackerId;
    }
    if (!shooter && shooterId) {
        try { shooter = world.getEntity(shooterId); } catch { shooter = undefined; }
    }

    // Do not hurt the bot with its own arrow or its own hit.
    if (botId && (shooterId === botId || projectileId === botId)) return;

    const amount = Number(event.damage);
    if (!Number.isFinite(amount) || amount <= 0) return;

    const cause = source.cause;
    const attempts = [];
    if (cause === 'projectile') {
        if (shooter) attempts.push({ cause: 'projectile', damagingEntity: shooter });
        attempts.push({ cause: 'projectile' });
        if (shooter) attempts.push({ cause: 'entityAttack', damagingEntity: shooter });
    } else {
        if (shooter) attempts.push({ cause, damagingEntity: shooter });
        attempts.push({ cause });
        if (shooter && cause !== 'entityAttack') attempts.push({ cause: 'entityAttack', damagingEntity: shooter });
    }
    attempts.push(undefined);

    for (const options of attempts) {
        try {
            if (bot.applyDamage(amount, options)) return;
        } catch { /* try the next safe option */ }
    }

    const now = system.currentTick ?? 0;
    if (now - (view.lastForwardWarn ?? -Infinity) > 200) {
        view.lastForwardWarn = now;
        console.warn(`[BotInventoryViewer] Could not forward ${cause} damage (${amount}) to ${watch.target?.name ?? 'bot'}`);
    }
});
