import { system } from "@minecraft/server";
import AbstractMobComponent from "../AbstractMobComponent.js";
import { findStandableNear } from "../../utils/StandablePosition.js";

const NAVIGATION_GROUP = "procedure:path_to_target";
const UNDERWATER_UPDATE_INTERVAL = 4;
const WATER_SEARCH_DISTANCE = 32;
const activeUnderwaterAdapters = new Set();
let underwaterRunId;

function isWaterBlock(block) {
    return block?.typeId === "minecraft:water" || block?.typeId === "minecraft:flowing_water";
}

/** Finds the water surface in the target's column, including targets resting on the seabed. */
function getWaterSurfaceY(dimension, location) {
    if (!dimension || !location) return null;
    const x = Math.floor(location.x);
    const z = Math.floor(location.z);
    const startY = Math.floor(location.y);

    // A target can be the solid block at the bottom of the water column, so
    // check its own level and the block immediately above it.
    for (const offset of [0, 1]) {
        let foundWater = false;
        for (let y = startY + offset; y < startY + offset + WATER_SEARCH_DISTANCE; y++) {
            let block;
            try { block = dimension.getBlock({ x, y, z }); }
            catch { return null; }
            if (isWaterBlock(block)) {
                foundWater = true;
                continue;
            }
            if (foundWater) return y - 1;
            break;
        }
    }
    return null;
}

function isUnderwaterGoal(body, target, goal) {
    if (!body?.dimension || !goal) return false;
    const surfaceY = getWaterSurfaceY(body.dimension, goal);
    const targetIsInWater = target?.isInWater === true || target?.isSwimming === true;
    if (surfaceY === null) return targetIsInWater;
    return goal.y < surfaceY - 0.25;
}

function scheduleUnderwaterAdapter(adapter) {
    activeUnderwaterAdapters.add(adapter);
    if (underwaterRunId !== undefined) return;
    underwaterRunId = system.runInterval(() => {
        for (const active of [...activeUnderwaterAdapters]) {
            try { active.updateUnderwaterNavigation(); }
            catch (error) { console.warn(`[GroupComponent] underwater update failed: ${error}`); }
        }
        if (activeUnderwaterAdapters.size === 0 && underwaterRunId !== undefined) {
            system.clearRun(underwaterRunId);
            underwaterRunId = undefined;
        }
    }, UNDERWATER_UPDATE_INTERVAL);
}

function unscheduleUnderwaterAdapter(adapter) {
    activeUnderwaterAdapters.delete(adapter);
    if (activeUnderwaterAdapters.size === 0 && underwaterRunId !== undefined) {
        system.clearRun(underwaterRunId);
        underwaterRunId = undefined;
    }
}

/**
 * SimulatedPlayer adapter for the navigation component group used by AIP.
 * AIP's custom entity activates minecraft:navigation.generic with can_swim;
 * a native SimulatedPlayer cannot change that component. Native navigation
 * also expects the player to be grounded when it starts, so deep-water goals
 * use swim + lookAtLocation + moveToLocation once the player enters water.
 *
 * This adapter only takes over for submerged targets. Ordinary navigation,
 * the brain's stuck detection, and PathToTarget recovery remain unchanged.
 */
export class GroupComponent extends AbstractMobComponent {
    constructor(entity) {
        super(entity);
        this.entity = entity;
        this.active = new Map();
        this.groups = new Map();
        this.events = new Map();
        this.underwaterMode = false;
        this.underwaterGoalKey = null;

        this.define(NAVIGATION_GROUP, {
            onAdd: (body, data) => this.startNavigation(body, data),
            onUpdate: (body, data) => {
                if (data?.force || this.targetKey(data) !== this.lastKey) {
                    this.startNavigation(body, data);
                } else {
                    this.syncUnderwaterAdapter(data);
                }
            },
            onRemove: (body) => {
                unscheduleUnderwaterAdapter(this);
                this.stopUnderwaterMovement();
                this.lastKey = null;
                this.stopMovement(body);
            },
        });
    }

    /** The native entity remains context.entity; this is only its action adapter. */
    movementController(body = this.entity) {
        try {
            const brain = body?.getMobComponent?.("BigBrainComponent");
            const controller = brain?.context?.controller ?? brain?.controller;
            if (controller?.entity === body) return controller;
        } catch { /* use the native SimulatedPlayer directly */ }
        return body;
    }

    stopUnderwaterMovement(body = this.entity) {
        if (!this.underwaterMode) return;
        const controller = this.movementController(body);
        try { controller?.stopSwimming?.(); } catch { /* entity may be unloading */ }
        this.underwaterMode = false;
        this.underwaterGoalKey = null;
    }

    stopMovement(body = this.entity) {
        const controller = this.movementController(body);
        try { controller?.stopMoving?.(); } catch { /* entity may be unloading */ }
        if (controller !== body) {
            try { body?.stopMoving?.(); } catch { /* entity may be unloading */ }
        }
    }

    targetKey(data) {
        const target = data?.target;
        if (target?.id && target.isValid) {
            // Path nodes are moved by teleport, so the position is part of the key.
            const p = target.location;
            return `entity:${target.id}@${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
        }
        const goal = data?.goal;
        if (goal && Number.isFinite(goal.x) && Number.isFinite(goal.y) && Number.isFinite(goal.z)) {
            return `location:${goal.x.toFixed(2)},${goal.y.toFixed(2)},${goal.z.toFixed(2)}`;
        }
        return null;
    }

    /** Accept a full path or a useful partial route; recovery handles a genuine dead end. */
    isNavigationAccepted(result) {
        if (result === null || result === undefined) return true;
        if (typeof result === "number") return result === 0;
        if (typeof result.isFullPath === "boolean") {
            if (result.isFullPath) return true;
            try { return (result.getPath?.() ?? []).length > 0; } catch { return false; }
        }
        return result !== false;
    }

    findStandableNearGoal(body, goal) {
        return findStandableNear(body?.dimension, goal);
    }

    syncUnderwaterAdapter(data) {
        const target = data?.target?.isValid ? data.target : null;
        const goal = target?.location ?? data?.goal;
        if (goal && isUnderwaterGoal(this.entity, target, goal)) {
            scheduleUnderwaterAdapter(this);
        } else {
            unscheduleUnderwaterAdapter(this);
            this.stopUnderwaterMovement();
        }
    }

    /**
     * Follow a submerged destination with the native SimulatedPlayer controls.
     * The call is issued only when the goal changes; the engine continues the
     * straight-line move while PathToTargetProcedure remains responsible for
     * detecting a genuine stall and starting its existing recovery procedure.
     */
    updateUnderwaterNavigation() {
        const data = this.active.get(NAVIGATION_GROUP);
        const body = this.entity;
        if (!data || !body?.isValid) {
            unscheduleUnderwaterAdapter(this);
            this.stopUnderwaterMovement(body);
            return;
        }

        const target = data.target?.isValid ? data.target : null;
        const goal = target?.location ?? data.goal;
        if (!goal || !isUnderwaterGoal(body, target, goal)) {
            unscheduleUnderwaterAdapter(this);
            this.stopUnderwaterMovement(body);
            return;
        }

        // Let normal navigation reach the water first. Once in water, replace
        // the surface-seeking native path with direct 3D swimming toward goal.
        if (body.isInWater !== true && body.isSwimming !== true) return;

        const controller = this.movementController(body);
        const goalKey = `${goal.x.toFixed(1)},${goal.y.toFixed(1)},${goal.z.toFixed(1)}`;
        if (this.underwaterMode && goalKey === this.underwaterGoalKey) return;

        try { controller?.stopMoving?.(); } catch {}
        try { controller?.swim?.(); } catch {}
        try { controller?.lookAtLocation?.(goal, "Continuous"); } catch {}
        try { controller?.moveToLocation?.({ x: goal.x, y: goal.y, z: goal.z }); }
        catch (error) { console.warn(`[GroupComponent] direct underwater move failed: ${error}`); }

        this.underwaterMode = true;
        this.underwaterGoalKey = goalKey;
    }

    startNavigation(body, data) {
        if (!body?.isValid) return false;
        const controller = this.movementController(body);
        const rawSpeed = Number.isFinite(data?.speed) ? data.speed : 1;
        const speed = Math.max(0, Math.min(1, rawSpeed));
        const target = data?.target;
        this.lastKey = this.targetKey(data);
        this.syncUnderwaterAdapter(data);

        // If already swimming toward a submerged target, do not hand control
        // back to native navigation (which tends to choose the surface route).
        if (this.underwaterMode || (body.isInWater === true && isUnderwaterGoal(body, target, target?.location ?? data?.goal))) {
            this.updateUnderwaterNavigation();
            if (this.underwaterMode) return true;
        }

        if (target?.isValid && typeof controller?.navigateToEntity === "function") {
            try {
                const result = controller.navigateToEntity(target, speed);
                if (this.isNavigationAccepted(result)) return true;
            } catch { /* try a walkable location next */ }
        }

        const goal = data?.goal ?? target?.location;
        if (!goal || !Number.isFinite(goal.x) || !Number.isFinite(goal.y) || !Number.isFinite(goal.z)) return false;

        const standable = this.findStandableNearGoal(body, goal);
        const candidates = [];
        if (standable) candidates.push({ x: standable.x + 0.5, y: standable.y, z: standable.z + 0.5 });
        const original = { x: goal.x, y: goal.y, z: goal.z };
        if (!standable || Math.hypot(original.x - candidates[0].x, original.y - candidates[0].y, original.z - candidates[0].z) > 0.25) {
            candidates.push(original);
        }

        for (const point of candidates) {
            try {
                const result = controller.navigateToLocation(point, speed);
                if (this.isNavigationAccepted(result)) return true;
                controller.stopMoving?.();
            } catch {
                try { controller.stopMoving?.(); } catch { /* already stopped */ }
            }
        }
        return false;
    }

    define(name, group) {
        this.groups.set(name, group);
        this.events.set(`${name}.enter`, { add: [name] });
        this.events.set(`${name}.exit`, { remove: [name] });
        return this;
    }

    add(name, data) {
        const group = this.groups.get(name);
        if (!group) return this;
        const nextData = data ?? {};
        if (this.active.has(name)) {
            const previous = this.active.get(name);
            this.active.set(name, nextData);
            try { group.onUpdate?.(this.entity, nextData, previous); } catch (error) {
                console.warn(`[GroupComponent] ${name} update failed: ${error}`);
            }
            return this;
        }
        this.active.set(name, nextData);
        try { group.onAdd?.(this.entity, nextData); } catch (error) {
            console.warn(`[GroupComponent] ${name} activation failed: ${error}`);
        }
        return this;
    }

    remove(name) {
        if (!this.active.has(name)) return this;
        const data = this.active.get(name);
        this.active.delete(name);
        try { this.groups.get(name)?.onRemove?.(this.entity, data); } catch { /* entity may be gone */ }
        return this;
    }

    has(name) { return this.active.has(name); }

    trigger(event, data) {
        const action = this.events.get(event);
        if (!action) return this;
        for (const name of action.add ?? []) this.add(name, data);
        for (const name of action.remove ?? []) this.remove(name);
        return this;
    }

    destroy() {
        for (const name of [...this.active.keys()]) this.remove(name);
        unscheduleUnderwaterAdapter(this);
        super.destroy?.();
    }
}
