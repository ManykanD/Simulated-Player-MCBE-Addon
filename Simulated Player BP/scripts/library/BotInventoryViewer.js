// BotInventoryViewer.js
// Chest-style inventory viewer for Simulated Players.
//
// Adapted from r4isen1920/InvSee (MIT license: keep the original copyright/license text with this file).
//
// Two ways to see a bot's inventory, both using the same 54-slot mirror layout:
//   1. Follower entity (like AI Players): one invisible entity tag "spui:inventory_follower"
//      follows each bot. It owns a 54-slot container that mirrors the bot's real
//      inventory, hotbar and equipment. The player presses Interact on the bot (the
//      follower is a little larger than the player hitbox, so the click lands on it)
//      and the game opens the chest screen directly. Nobody sits or rides.
//   2. Projector entity (InvSee): spawns a 54-slot container at the viewer, seats the
//      viewer on it, and the viewer presses the inventory key. This is kept for the
//      viewer block and the "Chest view" menu button because scripts cannot open a
//      container screen by themselves.
//
// Both containers are mirror views of the bot: changes in either direction are written
// back to the bot's real inventory/equipment.

import {
    world, system, DimensionTypes,
    EntityComponentTypes, EquipmentSlot, ItemComponentTypes, EntityDamageCause,
} from '@minecraft/server';
import { invalidatePlayerInventoryById } from '../inventory/PlayerInventoryCache.js';
import { ArtificialPlayer } from '../classes/ArtificialPlayer.js';

/* ---------------------------------------------------------------------- *
 *  Config: must match the entity / animation / UI files in this pack
 * ---------------------------------------------------------------------- */

const PROJECTOR_ENTITY = 'spui:inventory';
const FOLLOWER_ENTITY = 'spui:inventory_follower';
const PROJECTOR_TAG = 'spui';
const CONTAINER_PREFIX = '_spui:inventory:';
const ADMIN_TOOL = 'spui:admin_tool';

const RIDING_CANCEL_ANIMATION = 'animation.spui.player.riding.cancel';

const POLL_PERIOD = 4;        // ticks between full re-reads of the bot (equipment has no change event)
const HEARTBEAT_PERIOD = 20;  // ticks between abandoned-session / orphan checks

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

const isEquipment = (mirrorIndex) => mirrorIndex >= PLAYER_SIZE && mirrorIndex < MIRROR_SIZE;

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
 *  Projector session (InvSee style: viewer seated on a temporary container)
 * ---------------------------------------------------------------------- */

class ProjectorSession {
    constructor(viewer, bot, entity) {
        this.viewer = viewer;
        this.bot = bot;
        this.entity = entity;
        this.watch = null;
        /** Fingerprint each slot really shows, or '' when the projector refused it. */
        this.shown = new Array(MIRROR_SIZE).fill('');
    }

    /**
    * @param {import("@minecraft/server").Player} viewer
    * @param {ArtificialPlayer} bot
    */
    static create(viewer, bot) {
        try {
            const entity = viewer.dimension.spawnEntity(PROJECTOR_ENTITY, viewer.location);
            entity.addTag(PROJECTOR_TAG);
            entity.nameTag = `${CONTAINER_PREFIX}${bot.name}`;

            const rideable = entity.getComponent(EntityComponentTypes.Rideable);
            if (!rideable?.addRider(viewer)) {
                console.warn(`[BotInventoryViewer] Could not seat ${viewer.name} on the projector.`);
                entity.remove();
                return undefined;
            }

            system.runTimeout(() => {
                try {
                    viewer.playAnimation(RIDING_CANCEL_ANIMATION, {
                        stopExpression: 'q.is_sneaking || !q.is_riding',
                    });
                } catch { /* animation not installed: the viewer just keeps the riding pose */ }
            }, 2);

            return new ProjectorSession(viewer, bot, entity);
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to spawn projector (is "${PROJECTOR_ENTITY}" installed?): ${e}`);
            return undefined;
        }
    }

    get targetId() { return this.bot.id; }

    get valid() { return valid(this.entity) && valid(this.viewer); }

    get container() {
        if (!valid(this.entity)) return undefined;
        return this.entity.getComponent(EntityComponentTypes.Inventory)?.container;
    }

    /** True once the viewer has left (or been removed from) the seat. */
    get abandoned() {
        if (!this.valid) return true;
        try {
            const riding = this.viewer.getComponent(EntityComponentTypes.Riding);
            return riding?.entityRidingOn.id !== this.entity.id;
        } catch {
            return true;
        }
    }

    hasViewer() { return true; }

    readSlot(mirrorIndex) {
        try {
            return this.container?.getItem(toProjector(mirrorIndex));
        } catch {
            return undefined;
        }
    }

    /** Show a stack in the projector. Returns false when the projector cannot hold it. */
    writeSlot(mirrorIndex, item) {
        const container = this.container;
        if (!container) return false;
        try {
            container.setItem(toProjector(mirrorIndex), item);
            this.shown[mirrorIndex] = fingerprint(item);
            return true;
        } catch {
            // Out of range or refused: remember that this slot was never shown.
            this.shown[mirrorIndex] = '';
            return false;
        }
    }

    get viewerContainer() {
        return this.viewer.getComponent(EntityComponentTypes.Inventory)?.container;
    }

    reclaimUnmappedSlots() {
        const container = this.container;
        const viewerContainer = this.viewerContainer;
        if (!container || !viewerContainer) return;
        for (const slot of UNMAPPED_SLOTS) {
            const stray = container.getItem(slot);
            if (!stray) continue;
            const leftover = viewerContainer.addItem(stray);
            if (leftover) this.viewer.dimension.spawnItem(leftover, this.viewer.location);
            container.setItem(slot, undefined);
        }
    }

    reclaimViewerCursor() {
        const viewerContainer = this.viewerContainer;
        if (!viewerContainer) return false;
        return reclaimCursor(this.viewer, viewerContainer, this.viewer.dimension, this.viewer.location);
    }

    /** Returns a stack the bot refused to the world rather than letting it vanish. */
    dropRefused(item) {
        try {
            this.viewer.dimension.spawnItem(item, this.viewer.location);
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to drop refused item: ${e}`);
        }
    }

    dispose() {
        try {
            if (valid(this.entity)) {
                this.entity.getComponent(EntityComponentTypes.Rideable)?.ejectRiders();
                this.entity.remove();
            }
        } catch (e) {
            console.warn(`[BotInventoryViewer] Failed to dispose projector: ${e}`);
        }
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
    }

    get targetId() { return this.watch.targetId; }

    get valid() { return valid(this.entity) && validBot(this.watch.target); }

    get container() {
        if (!valid(this.entity)) return undefined;
        try {
            return this.entity.getComponent(EntityComponentTypes.Inventory)?.container;
        } catch {
            return undefined;
        }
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
 *  One bot: its follower container, any projector viewers, and the mirror
 * ---------------------------------------------------------------------- */

class TargetWatch {
    constructor(bot) {
        this.target = bot;
        this.sessions = [];
        this.follower = null;
        this.mirror = new Array(MIRROR_SIZE).fill('');
        this.dirty = true;
    }

    get targetId() {
        try { return this.target.id; } catch { return undefined; }
    }

    get isEmpty() { return this.sessions.length === 0 && !this.follower; }

    get views() {
        const views = [];
        if (this.follower) views.push(this.follower);
        for (const session of this.sessions) views.push(session);
        return views;
    }

    markDirty() { this.dirty = true; }

    /** Spawn the follower if it is missing, then fill it from the bot. */
    ensureFollower() {
        if (this.follower && valid(this.follower.entity)) return this.follower;
        if (this.follower) this.dropFollower();
        if (!validBot(this.target)) return null;
        try {
            const bot = this.target;
            const entity = bot.dimension.spawnEntity(FOLLOWER_ENTITY, bot.location);
            if (!entity) return null;
            entity.addTag(PROJECTOR_TAG);
            entity.nameTag = `${CONTAINER_PREFIX}${bot.name}`;
            const view = new FollowerView(this, entity);
            this.follower = view;
            followerByEntityId.set(entity.id, view);
            this.primeFromTarget();
            return view;
        } catch (e) {
            // The bot may be in an unloaded chunk: retry later without log spam.
            const now = system.currentTick ?? 0;
            if (now - (this._lastSpawnWarn ?? -Infinity) >= 200) {
                this._lastSpawnWarn = now;
                console.warn(`[BotInventoryViewer] Failed to spawn follower (is "${FOLLOWER_ENTITY}" installed?): ${e}`);
            }
            return null;
        }
    }

    /** Keep the follower on the bot (same spot, same dimension). */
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
                Math.abs(current.x - location.x) > 0.01 ||
                Math.abs(current.y - location.y) > 0.01 ||
                Math.abs(current.z - location.z) > 0.01;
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

    addSession(session) {
        session.watch = this;
        this.sessions.push(session);
        // Copy the bot's current state into the new projector without touching the mirror.
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i);
            session.writeSlot(i, item);
        }
        this.markDirty();
    }

    removeSession(session) {
        const i = this.sessions.indexOf(session);
        if (i >= 0) this.sessions.splice(i, 1);
    }

    /** A stack on any cursor is in no container; committing during that window turns a drag into a deletion. */
    isTransactionPending() {
        if (isHolding(this.target)) return true;
        if (this.sessions.some((s) => isHolding(s.viewer))) return true;
        return anyoneHoldingCursor;
    }

    tick() {
        if (!validBot(this.target)) return;
        if (this.isTransactionPending()) return;

        if (this.dirty) {
            this.dirty = false;
            this.pull();
        }
        const follower = this.follower;
        if (follower?.valid) {
            // Push every tick while someone is looking, else every POLL_PERIOD ticks.
            if (follower.hasViewer() || system.currentTick % POLL_PERIOD === 0) {
                this.push(follower);
                follower.reclaimUnmappedSlots();
            }
        }
        for (const session of this.sessions) {
            if (!session.valid) continue;
            this.push(session);
            session.reclaimUnmappedSlots();
        }
    }

    /** The bot is authoritative: fan every changed slot out to all views. */
    pull() {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i);
            const fp = fingerprint(item);
            if (fp === this.mirror[i]) continue;
            this.mirror[i] = fp;
            for (const view of this.views) {
                if (view.valid) view.writeSlot(i, item);
            }
        }
    }

    /** Fill every view from the bot and reset the mirror to match. */
    primeFromTarget() {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i);
            this.mirror[i] = fingerprint(item);
            for (const view of this.views) {
                if (view.valid) view.writeSlot(i, item);
            }
        }
    }

    /** The viewer is authoritative for slots they changed: write through, fan out to other views. */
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
            for (const other of this.views) {
                if (other !== view && other.valid) other.writeSlot(i, item);
            }
        }
    }

    /** Restores a slot the bot would not accept (e.g., a chestplate on the legs slot). */
    reject(view, index, item) {
        const current = this.readTarget(index);
        this.mirror[index] = fingerprint(current);
        for (const other of this.views) {
            if (other !== view && other.valid) other.writeSlot(index, current);
        }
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

    readTarget(index) {
        if (!validBot(this.target)) return undefined;
        if (index < PLAYER_SIZE) {
            const container = this.targetContainer;
            try { return container?.getItem(index); } catch { return undefined; }
        }
        const slot = EQUIPMENT_ORDER[index - PLAYER_SIZE];
        if (!slot) return undefined;
        try { return this.target.equippable?.getEquipment(slot); } catch { return undefined; }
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
const byViewer = new Map();           // viewer id -> ProjectorSession
const byProjector = new Map();        // projector entity id -> ProjectorSession
const followerByEntityId = new Map(); // follower entity id -> FollowerView

let anyoneHoldingCursor = false;

/**
 * Open a chest-style inventory view of a bot for a player using a seated projector.
 * @param {import('@minecraft/server').Player} viewer
 * @param {ArtificialPlayer} bot
 * @returns {boolean} false if it couldn't be opened (check the content log)
 */
export function openBotInventory(viewer, bot) {
    if (!bot || !validBot(bot)) return false;

    closeForViewer(viewer.id);

    let watch = watches.get(bot);
    if (!watch) {
        watch = new TargetWatch(bot);
        watches.set(bot, watch);
    }
    watch.ensureFollower();

    const session = ProjectorSession.create(viewer, bot);
    if (!session) return false;

    watch.addSession(session);
    byViewer.set(viewer.id, session);
    byProjector.set(session.entity.id, session);
    return true;
}

/** Close whatever projector inventory view this player has open. */
export function closeBotInventory(viewerId) { closeForViewer(viewerId); }

/** Close every open projector inventory view. */
export function closeAllInventoryViews() {
    for (const session of [...byProjector.values()]) closeSession(session);
}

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

function closeForViewer(viewerId) {
    const session = byViewer.get(viewerId);
    if (session) closeSession(session);
}

function closeByProjector(entityId) {
    const session = byProjector.get(entityId);
    if (session) closeSession(session);
}

function closeSession(session) {
    byViewer.delete(session.viewer.id);
    byProjector.delete(session.entity.id);

    settle(session);

    session.watch?.removeSession(session);
    session.dispose();
}

/** Commits what the viewer left behind: pending slot edits first, then any stack stuck on their cursor. */
function settle(session) {
    if (!session.valid) return;
    const watch = session.watch;
    if (!watch || !validBot(watch.target)) return;

    const held = peekCursor(session.viewer);
    const belongsToTarget = held ? watch.claimsFromTarget(session, held) : false;

    watch.push(session);
    session.reclaimUnmappedSlots();
    if (!held) return;

    const targetContainer = watch.targetContainer;
    if (belongsToTarget && targetContainer) {
        if (reclaimCursor(session.viewer, targetContainer, watch.target.dimension, watch.target.location)) {
            invalidatePlayerInventoryById(watch.target.id);
        }
        watch.markDirty();
        return;
    }
    session.reclaimViewerCursor();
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

/** Remove projector and follower entities nobody owns (e.g. after a script reload). */
function sweepOrphans() {
    for (const dim of DimensionTypes.getAll()) {
        let dimension;
        try {
            dimension = world.getDimension(dim.typeId);
        } catch {
            continue;
        }
        for (const type of [PROJECTOR_ENTITY, FOLLOWER_ENTITY]) {
            let entities;
            try {
                entities = dimension.getEntities({ type, tags: [PROJECTOR_TAG] });
            } catch {
                continue;
            }
            for (const entity of entities) {
                const owned = type === FOLLOWER_ENTITY
                    ? followerByEntityId.has(entity.id)
                    : byProjector.has(entity.id);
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
    anyoneHoldingCursor = anyPlayerHoldingCursor();

    const liveBots = new Set();
    for (const bot of ArtificialPlayer.getAll()) {
        if (!validBot(bot)) continue;
        liveBots.add(bot);

        let watch = watches.get(bot);
        if (!watch) {
            watch = new TargetWatch(bot);
            watches.set(bot, watch);
        }

        watch.ensureFollower();
        watch.followBot();

        const watching = watch.follower?.hasViewer() || watch.sessions.length > 0;
        if (watching || tickCount % POLL_PERIOD === 0) watch.markDirty();
        watch.tick();
    }

    // Drop watches for bots that disconnected, died or were removed.
    for (const [bot, watch] of [...watches]) {
        if (liveBots.has(bot)) continue;
        for (const session of [...watch.sessions]) closeSession(session);
        watch.dropFollower();
        watches.delete(bot);
    }

    if (tickCount % HEARTBEAT_PERIOD === 0) {
        for (const session of [...byProjector.values()]) {
            if (session.abandoned) closeSession(session);
        }
        sweepOrphans();
    }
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
});

world.afterEvents.entityContainerClosed.subscribe((event) => {
    const entity = event.entity;
    if (!entity) return;
    const session = byProjector.get(entity.id);
    if (session) {
        const projectorId = entity.id;
        system.run(() => closeByProjector(projectorId));
        return;
    }
    const view = followerByEntityId.get(entity.id);
    if (view) system.run(() => onFollowerContainerClosed(view));
});

world.afterEvents.entityRemove.subscribe((event) => {
    closeByProjector(event.removedEntityId);
    const view = followerByEntityId.get(event.removedEntityId);
    if (!view) return;
    followerByEntityId.delete(event.removedEntityId);
    if (view.watch?.follower === view) view.watch.follower = null;
    view.viewers.clear();
});

world.afterEvents.playerLeave.subscribe((event) => {
    closeForViewer(event.playerId);
    for (const view of followerByEntityId.values()) {
        for (const viewer of [...view.viewers]) {
            if (viewer.id === event.playerId) view.viewers.delete(viewer);
        }
    }
});

world.afterEvents.playerDimensionChange.subscribe((event) => {
    const player = event.player;
    if (!player) return;
    closeForViewer(player.id);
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

// The follower hitbox is slightly larger than the bot's, so melee hits can land
// on the follower. Pass them to the real Simulated Player so damage, hurt sounds
// and the hit reaction still work.
world.afterEvents.entityHitEntity.subscribe((event) => {
    const view = followerByEntityId.get(event.hitEntity?.id);
    if (!view) return;
    const attacker = event.damagingEntity;
    const bot = view.watch?.target;
    if (!attacker || !validBot(bot)) return;
    try {
        if (attacker.id === bot.id) return;
    } catch {
        return;
    }
    try {
        bot.applyDamage(1, { cause: EntityDamageCause.entityAttack, damagingEntity: attacker });
    } catch { /* bot or attacker gone */ }
});
