// BotInventoryViewer.js
// Chest-style inventory viewer for Simulated Players.
//
// Adapted from r4isen1920/InvSee (MIT license: keep the original copyright/license text with this file).
// How it works (same idea as InvSee):
//   1. A "projector" entity with a 54-slot container is spawned and the viewer is seated on it.
//   2. The bot's inventory + armor/offhand are mirrored into that container every few ticks,
//      and anything the viewer moves around is written back to the bot.
//   3. Closing the screen dismounts the viewer and removes the projector.
// The projector entity, the riding animation and the chest UI JSON come from the InvSee resource/behavior
// pack files (this script only replaces its main.js).
//
// Targets are ArtificialPlayer wrappers (they expose .inventory, .equippable, .isValid, .id, .dimension, .location).

import {
    world, system, DimensionTypes,
    EntityComponentTypes, EquipmentSlot, ItemComponentTypes,
} from '@minecraft/server';
import { invalidatePlayerInventoryById } from '../inventory/PlayerInventoryCache.js';

/** @typedef {import('classes/ArtificialPlayer.js').ArtificialPlayer} ArtificialPlayer */

/* ---------------------------------------------------------------------- *
 *  Config: must match the InvSee entity / animation / UI files you copied
 * ---------------------------------------------------------------------- */

const PROJECTOR_ENTITY = 'spui:inventory';
const PROJECTOR_TAG = 'spui';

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
 *  One viewer <-> one projector entity
 * ---------------------------------------------------------------------- */

class ProjectorSession {
    constructor(viewer, bot, entity) {
        this.viewer = viewer;
        this.bot = bot;
        this.entity = entity;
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
            entity.nameTag = `_spui:inventory:${bot.name}`;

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
    dropAtViewer(item) {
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
 *  One bot, any number of viewers: keeps the mirror in sync both ways
 * ---------------------------------------------------------------------- */

class TargetWatch {
    constructor(bot) {
        this.target = bot;
        this.sessions = [];
        this.mirror = new Array(MIRROR_SIZE).fill('');
        this.dirty = true;
    }

    get targetId() { return this.target.id; }
    get isEmpty() { return this.sessions.length === 0; }

    addSession(session) {
        this.sessions.push(session);
        this.prime(session);
    }

    removeSession(session) {
        const i = this.sessions.indexOf(session);
        if (i >= 0) this.sessions.splice(i, 1);
    }

    markDirty() { this.dirty = true; }

    /** A stack on any cursor is in no container; committing during that window turns a drag into a deletion. */
    isTransactionPending() {
        if (isHolding(this.target)) return true;
        return this.sessions.some((s) => isHolding(s.viewer));
    }

    tick() {
        if (!valid(this.target) || this.isTransactionPending()) return;

        if (this.dirty) {
            this.dirty = false;
            this.pull();
        }
        for (const session of this.sessions) {
            if (!session.valid) continue;
            this.push(session);
            session.reclaimUnmappedSlots();
        }
    }

    /** The bot is authoritative: fan every changed slot out to all projectors. */
    pull() {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i);
            const fp = fingerprint(item);
            if (fp === this.mirror[i]) continue;
            this.mirror[i] = fp;
            for (const session of this.sessions) session.writeSlot(i, item);
        }
    }

    /** The viewer is authoritative for slots they changed: write through, fan out to other viewers. */
    push(session) {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = session.readSlot(i);
            const fp = fingerprint(item);
            if (fp === this.mirror[i]) continue;

            // An empty viewer slot means "the viewer took it" only if the slot was
            // actually shown. When the projector never held that stack, an empty
            // slot is a failed projection, and clearing the bot would delete it.
            if (item === undefined && this.mirror[i] !== '' && session.shown[i] !== this.mirror[i]) {
                this.markDirty();
                continue;
            }

            if (!this.writeTarget(i, item)) {
                this.reject(session, i, item);
                continue;
            }
            this.mirror[i] = fp;
            for (const other of this.sessions) {
                if (other !== session) other.writeSlot(i, item);
            }
        }
    }

    /** Restores a slot the bot would not accept (e.g. a chestplate on the legs slot). */
    reject(session, index, item) {
        const current = this.readTarget(index);
        this.mirror[index] = fingerprint(current);
        for (const other of this.sessions) other.writeSlot(index, current);
        session.writeSlot(index, current);
        if (item) session.dropAtViewer(item);
    }

    /** True when a held stack matches a mirror entry the projector no longer holds (lifted from the bot). */
    claimsFromTarget(session, held) {
        const fp = fingerprint(held);
        for (let i = 0; i < MIRROR_SIZE; i++) {
            if (this.mirror[i] !== fp) continue;
            if (session.readSlot(i) === undefined) return true;
        }
        return false;
    }

    get targetContainer() {
        if (!valid(this.target)) return undefined;
        return this.target.inventory;
    }

    prime(session) {
        for (let i = 0; i < MIRROR_SIZE; i++) {
            const item = this.readTarget(i);
            this.mirror[i] = fingerprint(item);
            session.writeSlot(i, item);
        }
    }

    readTarget(index) {
        if (!valid(this.target)) return undefined;
        if (index < PLAYER_SIZE) return this.targetContainer?.getItem(index);
        const slot = EQUIPMENT_ORDER[index - PLAYER_SIZE];
        return slot ? this.target.equippable?.getEquipment(slot) : undefined;
    }

    /** False when the bot refuses the stack. */
    writeTarget(index, item) {
        if (!valid(this.target)) return false;
        if (index < PLAYER_SIZE) {
            const container = this.targetContainer;
            if (!container) return false;
            container.setItem(index, item);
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

const watches = new Map();       // bot id -> TargetWatch
const byViewer = new Map();      // viewer id -> ProjectorSession
const byProjector = new Map();   // projector entity id -> ProjectorSession

/**
 * Open the chest-style inventory view of a bot for a player.
 * @param {import('@minecraft/server').Player} viewer
 * @param {import('../classes/ArtificialPlayer.js').ArtificialPlayer} bot
 * @returns {boolean} false if it couldn't be opened (check the content log)
 */
export function openBotInventory(viewer, bot) {
    if (!bot || !valid(bot)) return false;

    closeForViewer(viewer.id);

    const session = ProjectorSession.create(viewer, bot);
    if (!session) return false;

    let watch = watches.get(bot.id);
    if (!watch) {
        watch = new TargetWatch(bot);
        watches.set(bot.id, watch);
    }
    watch.addSession(session);
    byViewer.set(viewer.id, session);
    byProjector.set(session.entity.id, session);
    return true;
}

/** Close whatever inventory view this player has open. */
export function closeBotInventory(viewerId) { closeForViewer(viewerId); }

/** Close every open inventory view. */
export function closeAllInventoryViews() {
    for (const session of [...byProjector.values()]) closeSession(session);
}

function closeForViewer(viewerId) {
    const session = byViewer.get(viewerId);
    if (session) closeSession(session);
}

function closeForTarget(targetId) {
    const watch = watches.get(targetId);
    if (!watch) return;
    for (const session of [...watch.sessions]) closeSession(session);
    watches.delete(targetId);
}

function closeByProjector(entityId) {
    const session = byProjector.get(entityId);
    if (session) closeSession(session);
}

function closeSession(session) {
    byViewer.delete(session.viewer.id);
    byProjector.delete(session.entity.id);

    settle(session);

    const watch = watches.get(session.targetId);
    watch?.removeSession(session);
    if (watch?.isEmpty) watches.delete(session.targetId);

    session.dispose();
}

/** Commits what the viewer left behind: pending slot edits first, then any stack stuck on their cursor. */
function settle(session) {
    if (!session.valid) return;
    const watch = watches.get(session.targetId);
    if (!watch) return;

    const held = peekCursor(session.viewer);
    const belongsToTarget = held ? watch.claimsFromTarget(session, held) : false;

    if (valid(watch.target)) watch.push(session);
    session.reclaimUnmappedSlots();
    if (!held) return;

    const targetContainer = watch.targetContainer;
    if (belongsToTarget && targetContainer && valid(watch.target)) {
        if (reclaimCursor(session.viewer, targetContainer, watch.target.dimension, watch.target.location)) {
            invalidatePlayerInventoryById(watch.target.id);
        }
        watch.markDirty();
        return;
    }
    session.reclaimViewerCursor();
}

/** Remove projector entities nobody owns (e.g. after a script reload). */
function sweepOrphans() {
    for (const dim of DimensionTypes.getAll()) {
        let entities;
        try {
            entities = world.getDimension(dim.typeId).getEntities({ type: PROJECTOR_ENTITY, tags: [PROJECTOR_TAG] });
        } catch {
            continue;
        }
        for (const entity of entities) {
            if (!byProjector.has(entity.id)) {
                try { entity.remove(); } catch { /* already gone */ }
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

    for (const watch of [...watches.values()]) {
        if (!valid(watch.target)) {     // the bot disconnected
            closeForTarget(watch.targetId);
            continue;
        }
        if (tickCount % POLL_PERIOD === 0) watch.markDirty();
        watch.tick();
    }

    if (tickCount % HEARTBEAT_PERIOD === 0) {
        for (const session of [...byProjector.values()]) {
            if (session.abandoned) closeSession(session);
        }
        sweepOrphans();
    }
}, 1);

world.afterEvents.playerInventoryItemChange.subscribe((event) => {
    watches.get(event.player.id)?.markDirty();
});

world.afterEvents.entityContainerClosed.subscribe((event) => {
    const session = byProjector.get(event.entity.id);
    if (!session) return;
    const projectorId = session.entity.id;
    system.run(() => closeByProjector(projectorId));
});

world.afterEvents.entityRemove.subscribe((event) => {
    closeByProjector(event.removedEntityId);
});

world.afterEvents.playerLeave.subscribe((event) => {
    closeForViewer(event.playerId);
    closeForTarget(event.playerId);
});

world.afterEvents.playerDimensionChange.subscribe((event) => {
    closeForViewer(event.player.id);
});