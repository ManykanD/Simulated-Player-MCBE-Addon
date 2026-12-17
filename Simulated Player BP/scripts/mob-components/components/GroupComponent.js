import AbstractMobComponent from "../AbstractMobComponent.js";
import { findStandableNear } from "../../utils/StandablePosition.js";

/**
 * SimulatedPlayer adapter for the navigation component group used by AIP.
 * AIP's custom entity activates native behavior groups; a native player must
 * use the GameTest SimulatedPlayer navigation API instead. The brain's
 * PathToTargetProcedure/NavigateToTargetStep owns stuck detection and recovery,
 * so this component deliberately does not run a competing watchdog.
 */
export class GroupComponent extends AbstractMobComponent {
    constructor(entity) {
        super(entity);
        this.entity = entity;
        this.active = new Map();
        this.groups = new Map();
        this.events = new Map();

        this.define("procedure:path_to_target", {
            onAdd: (body, data) => this.startNavigation(body, data),
            onUpdate: (body, data, previous) => {
                if (data?.force || this.targetKey(data) !== this.lastKey) {
                    this.startNavigation(body, data);
                }
            },
            onRemove: (body) => { this.lastKey = null; this.stopMovement(body); },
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

    startNavigation(body, data) {
        if (!body?.isValid) return false;
        const controller = this.movementController(body);
        const rawSpeed = Number.isFinite(data?.speed) ? data.speed : 1;
        const speed = Math.max(0, Math.min(1, rawSpeed));
        const target = data?.target;
        this.lastKey = this.targetKey(data);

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
        super.destroy?.();
    }
}
