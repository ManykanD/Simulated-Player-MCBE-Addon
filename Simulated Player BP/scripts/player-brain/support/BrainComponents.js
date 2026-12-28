import { world } from "@minecraft/server";
import VirtualEquipmentComponent from "../../inventory/VirtualEquipmentComponent.js";
import VirtualHotbarComponent from "../../inventory/VirtualHotbarComponent.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { MobComponentManager } from "../../mob-components/MobComponentManager.js";

/**
 * Components the AI routines ask for via getMobComponent.
 * These stand in for the AI Players custom mob components.
 */
const cache = new WeakMap();

function getBag(entity) {
    let bag = cache.get(entity);
    if (!bag) {
        bag = {};
        cache.set(entity, bag);
    }
    return bag;
}

export function getMobComponent(entity, name, context) {
    if (!entity) return null;
    if (name === "GroupComponent") return MobComponentManager.get(entity, name);
    const bag = getBag(entity);

    if (name === "VirtualEquipmentComponent") {
        if (!bag.equip) {
            try { bag.equip = new VirtualEquipmentComponent(entity); }
            catch (e) { bag.equip = { getSlot: () => null, setSlot: () => {}, clearSlot: () => {} }; }
        }
        return bag.equip;
    }
    if (name === "VirtualHotbarComponent") {
        if (!bag.hotbar) {
            try { bag.hotbar = new VirtualHotbarComponent(entity); }
            catch (e) { bag.hotbar = { getSlot: () => null, setSlot: () => {}, getSelectedSlot: () => 0, setSelectedSlot: () => {} }; }
        }
        return bag.hotbar;
    }
    if (name === "VirtualInventoryComponent") {
        if (!bag.inv) {
            try { bag.inv = new VirtualInventoryComponent(entity); }
            catch (e) { bag.inv = { hasItemType: () => false, get: () => null }; }
        }
        return bag.inv;
    }
    if (name === "MovementComponent") {
        if (!bag.move) {
            bag.move = {
                isSwimming: () => {
                    try { return entity.isInWater || entity.isSwimming || false; }
                    catch { return false; }
                },
            };
        }
        return bag.move;
    }
    if (name === "EntityHitComponent") {
        if (!bag.hit) {
            bag.hit = {
                get lastHitByEntity() {
                    return context?.recall?.("attacker") ?? null;
                },
            };
        }
        return bag.hit;
    }
    if (name === "PlayerBrainComponent" || name === "BigBrainComponent") {
        if (!bag.brain) {
            bag.brain = createPlayerBrainShim(entity, context);
        }
        return bag.brain;
    }
    if (name === "FeatureReacherEmitterComponent") {
        return context?.brain?.featureReacherEmitter ?? null;
    }
    if (name === "NodeComponent") {
        return null; // only on PathNode
    }
    return null;
}

const shims = new Set();
let shimEventsWired = false;

function ensureShimEventsWired() {
    if (shimEventsWired) return;
    shimEventsWired = true;
    // Mirror of BigBrainComponent's world-event fan-out: every brain shim gets
    // notified of the events the adapted routines listen for.
    const fire = (subs, event) => {
        for (const shim of shims) {
            for (const fn of subs) {
                try { fn(event); } catch { /* one bad listener must not stop the rest */ }
            }
        }
    };
    try {
        world.afterEvents.playerEmote.subscribe((event) => {
            for (const shim of shims) fire(shim._emoteSubs, event);
        });
    } catch { /* event unavailable on this version */ }
    try {
        world.afterEvents.playerBreakBlock.subscribe((event) => {
            for (const shim of shims) fire(shim._breakSubs, event);
        });
    } catch { /* event unavailable */ }
    try {
        world.afterEvents.entityDie.subscribe((event) => {
            for (const shim of shims) fire(shim._dieSubs, event);
        });
    } catch { /* event unavailable */ }
}

function createPlayerBrainShim(entity, context) {
    const emoteSubs = new Set();
    const breakSubs = new Set();
    const dieSubs = new Set();
    const shim = {
        get root() { return context?.stateComponent?.root ?? context?.brain?.root ?? null; },
        get stateHistory() { return context?.recall?.("stateHistory") ?? []; },
        subscribeToPlayerEmote(fn) { if (fn) emoteSubs.add(fn); },
        unsubscribeFromPlayerEmote(fn) { emoteSubs.delete(fn); },
        subscribeToPlayerBreakBlock(fn) { if (fn) breakSubs.add(fn); },
        unsubscribeFromPlayerBreakBlock(fn) { breakSubs.delete(fn); },
        subscribeToEntityDie(fn) { if (fn) dieSubs.add(fn); },
        unsubscribeFromEntityDie(fn) { dieSubs.delete(fn); },
        tryTeleportToNearestPlayer() {
            const bot = context?.controller;
            const player = context?.getValue?.("nearest_player");
            if (bot && player?.entity?.location) {
                try { bot.teleport({ location: player.entity.location, dimension: player.entity.dimension }); }
                catch { /* ignore */ }
            }
        },
    };
    // Expose the listener sets to the shared fan-out and register this shim.
    shim._emoteSubs = emoteSubs;
    shim._breakSubs = breakSubs;
    shim._dieSubs = dieSubs;
    shims.add(shim);
    ensureShimEventsWired();
    return shim;
}
