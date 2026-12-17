import FleeStepData from "../../data/player-brain/steps/FleeStepData.js";
import { NearbyEnemiesVar } from "../context/NearbyEnemiesVar.js";
import { findStandableNear, isStandablePosition } from "../../utils/StandablePosition.js";
import { Step } from "../Step.js";

const MAX_NAVIGATION_FAILURES = 3;

/** Flee from nearby threats using native SimulatedPlayer navigation. */
export class FleeStep extends Step {
    onEnter() {
        super.onEnter();
        this.isFinished = false;
        this.navigationFailures = 0;
        this.timeoutDuration = FleeStepData.TimeoutDuration;
        this.flee();
    }

    onActiveTick() {
        super.onActiveTick();
        if (!this.entity?.isValid || this.isFinished) return;
        if (this.activeTicks % FleeStepData.RepathInterval !== 0) return;

        const threats = this.getThreats();
        if (threats.length === 0) return this.complete();
        const nearest = Math.min(...threats.map((t) => this.distanceTo(t)));
        if (nearest >= FleeStepData.SafeDistance) return this.complete();
        this.flee(threats);
    }

    onExit(exitType) {
        try {
            const actor = this.context.controller?.entity === this.entity ? this.context.controller : this.entity;
            actor.isSprinting = false;
            actor.stopMoving?.();
            if (actor !== this.entity) this.entity.stopMoving?.();
        } catch { /* body may be gone */ }
        super.onExit(exitType);
    }

    getThreats() {
        return (this.context.getValue(NearbyEnemiesVar) ?? []).filter((e) => e?.isValid);
    }

    distanceTo(other) {
        const a = this.entity.location;
        const b = other.location;
        return Math.hypot(a.x - b.x, a.z - b.z);
    }

    findFleePoint(x, z, y) {
        const dimension = this.entity.dimension;
        const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y);
        if (isStandablePosition(dimension, bx, by, bz)) {
            return { x: bx + 0.5, y: by, z: bz + 0.5 };
        }
        const nearby = findStandableNear(dimension, { x: bx, y: by, z: bz }, { maxRadius: 3 });
        if (nearby) return { x: nearby.x + 0.5, y: nearby.y, z: nearby.z + 0.5 };

        // Try nearby feet heights if the selected away-point is on uneven ground.
        for (let feetY = by + 3; feetY >= by - 3; feetY--) {
            if (isStandablePosition(dimension, bx, feetY, bz)) {
                return { x: bx + 0.5, y: feetY, z: bz + 0.5 };
            }
        }
        return null;
    }

    recordNavigationFailure(message) {
        this.navigationFailures++;
        if (this.navigationFailures === 1) console.warn(`[FleeStep] ${message}`);
        if (this.navigationFailures >= MAX_NAVIGATION_FAILURES) this.fail();
    }

    flee(threats = this.getThreats()) {
        if (!this.entity?.isValid) return this.fail();
        if (threats.length === 0) return this.complete();

        const me = this.entity.location;
        let cx = 0, cz = 0;
        for (const threat of threats) {
            cx += threat.location.x;
            cz += threat.location.z;
        }
        cx /= threats.length;
        cz /= threats.length;

        let dx = me.x - cx, dz = me.z - cz;
        const length = Math.hypot(dx, dz);
        if (length < 0.001) {
            // If threats overlap our position, choose a deterministic escape direction.
            const yaw = this.entity.getRotation?.().y ?? 0;
            const radians = (yaw + 180) * Math.PI / 180;
            dx = -Math.sin(radians);
            dz = Math.cos(radians);
        } else {
            dx /= length;
            dz /= length;
        }

        const x = me.x + dx * FleeStepData.RunDistance;
        const z = me.z + dz * FleeStepData.RunDistance;
        const point = this.findFleePoint(x, z, me.y);
        if (!point) {
            try { (this.context.controller?.entity === this.entity ? this.context.controller : this.entity).isSprinting = false; } catch {}
            this.recordNavigationFailure("could not find a walkable escape point");
            return;
        }

        const actor = this.context.controller?.entity === this.entity ? this.context.controller : this.entity;
        try {
            actor.isSprinting = true;
            // SimulatedPlayer's native navigation speed uses 1 as the safe
            // maximum; sprinting supplies the faster gait (AIP's 1.3 behavior).
            const speed = Math.max(0.1, Math.min(1, FleeStepData.Speed));
            if (typeof actor?.navigateToLocation !== "function") throw new Error("navigateToLocation is unavailable on the SimulatedPlayer");
            const result = actor.navigateToLocation(point, speed);
            const rejected = (typeof result === "number" && result !== 0)
                || (result?.isFullPath === false && (result.getPath?.() ?? []).length === 0);
            if (rejected) {
                actor.isSprinting = false;
                this.recordNavigationFailure("SimulatedPlayer rejected the escape path");
                return;
            }
            this.navigationFailures = 0;
        } catch (error) {
            try { actor.isSprinting = false; } catch {}
            this.recordNavigationFailure(`navigation request failed: ${error}`);
        }
    }
}
FleeStep.definition = {
    identifier: "step:flee",
    priority: FleeStepData.Priority,
    timeoutDuration: FleeStepData.TimeoutDuration
};
