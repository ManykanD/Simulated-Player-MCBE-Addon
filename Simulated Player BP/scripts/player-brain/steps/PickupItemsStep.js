import PickupItemsStepData from "../../data/player-brain/steps/PickupItemsStepData.js";
import TryPickupItemsProcedureData from "../../data/player-brain/procedures/TryPickupItemsProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
import Navigation from "../../library/Navigation.js";

const DROP_SEARCH_RADIUS = 16;
const IGNORED_ITEM_TAGS = ["spui:thrown", "spui:clutter"];
/** Do not retry a drop that could not be reached for this many ticks. */
const DROP_RETRY_DELAY = 20 * 20;
/** In water the body always bobs a little, so use separate still limits. */
const WATER_STILL_HORIZONTAL_SPEED = 0.03;
const WATER_STILL_VERTICAL_SPEED = 0.3;
/** Re-issue navigation at the path procedure's cadence. */
const NAV_REFRESH_INTERVAL = 10;
/** How often to check that the bot actually moves toward the drop. */
const STUCK_SAMPLE_INTERVAL = 20;
/** Minimum movement between samples before the drop is given up as unreachable. */
const STUCK_MOVE_THRESHOLD = 0.25;

export class PickupItemsStep extends Step {
    setDistanceType(type) {
        this.distanceType = type === "far" ? "far" : "near";
    }

    onEnter() {
        this.maxTicks = this.distanceType === "far"
            ? PickupItemsStepData.FarTimeoutDuration
            : PickupItemsStepData.NearTimeoutDuration;
        // An unreachable drop is normal. Handle the timeout here so the pickup
        // routine completes instead of failing and logging every 20 seconds.
        this.timeoutDuration = 0;
        this.stillTicks = 0;
        const now = this.now;
        for (const [id, expiry] of this.failedDrops) {
            if (expiry <= now) this.failedDrops.delete(id);
        }
        this.failedDropIds = new Set(this.failedDrops.keys());
        this.reachedDropIds = new Set();
        this.targetDrop = null;
        this.nextNavTick = 0;
        this.nextStuckSampleTick = 0;
        this.lastSamplePosition = null;
        if (this.distanceType === "far") this.acquireAndNavigate();
    }

    onActiveTick() {
        if (this.activeTicks > this.maxTicks) {
            this.handleTimeout();
            return;
        }
        if (this.distanceType === "far") this.updateFarPickup();
        else this.checkStill();
    }

    handleTimeout() {
        if (this.targetDrop?.isValid) this.markDropFailed(this.targetDrop);
        this.clearTarget();
        this.stopNavigation();
        if (this.distanceType === "far" && this.acquireAndNavigate()) return;
        this.complete();
    }

    markDropFailed(drop) {
        if (!drop?.id) return;
        this.failedDrops.set(drop.id, this.now + DROP_RETRY_DELAY);
        this.failedDropIds?.add(drop.id);
    }

    updateFarPickup() {
        const entity = this.entity;
        if (!entity?.isValid) return;

        if (this.targetDrop) {
            if (!this.targetDrop.isValid) {
                this.clearTarget();
                this.stopNavigation();
            } else if (PlayerActions.distanceTo(this.context, this.targetDrop) <= TryPickupItemsProcedureData.PickupDistance) {
                // Inside native player pickup range: stop and let the game collect it.
                this.reachedDropIds?.add(this.targetDrop.id);
                this.stopNavigation();
                this.clearTarget();
            }
        }

        if (!this.targetDrop) {
            if (this.acquireAndNavigate()) return;
            // No reachable drops left: wait still so drops at our feet are collected, then finish.
            this.checkStill();
            return;
        }

        this.refreshNavigation();
        Navigation.for(this.context)?.tick();
        this.checkStuck();
    }

    acquireAndNavigate() {
        const drop = this.findNearestDrop();
        if (!drop) return false;
        this.targetDrop = drop;
        this.nextNavTick = 0;
        this.lastSamplePosition = null;
        this.nextStuckSampleTick = this.now + STUCK_SAMPLE_INTERVAL;
        this.startNavigation(drop, true);
        return true;
    }

    findNearestDrop() {
        const entity = this.entity;
        if (!entity?.isValid || !entity.dimension) return null;

        let drops;
        try {
            drops = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                maxDistance: DROP_SEARCH_RADIUS,
                excludeTags: IGNORED_ITEM_TAGS
            });
        } catch {
            return null;
        }

        let nearest = null;
        let nearestDistanceSq = Infinity;
        for (const drop of drops) {
            if (!drop?.isValid) continue;
            if (this.failedDropIds?.has(drop.id)) continue;
            if (this.reachedDropIds?.has(drop.id)) continue;
            const dx = drop.location.x - entity.location.x;
            const dy = drop.location.y - entity.location.y;
            const dz = drop.location.z - entity.location.z;
            const distanceSq = dx * dx + dy * dy + dz * dz;
            if (distanceSq < nearestDistanceSq) {
                nearest = drop;
                nearestDistanceSq = distanceSq;
            }
        }
        return nearest;
    }

    refreshNavigation() {
        if (this.now < this.nextNavTick) return;
        this.nextNavTick = this.now + NAV_REFRESH_INTERVAL;
        this.startNavigation(this.targetDrop, false);
    }

    /** Walk to the drop with the shared Grid Navigation library. */
    startNavigation(drop, force) {
        const entity = this.entity;
        if (!entity?.isValid || !drop?.isValid) return;
        const goal = drop.location;
        if (!goal) return;
        const navigation = Navigation.for(this.context);
        if (!navigation) return;
        navigation.setGoal(
            { x: goal.x, y: goal.y, z: goal.z },
            { dimension: entity.dimension, withinRadius: 1.5, speed: 1, force }
        );
    }

    stopNavigation() {
        try { Navigation.for(this.context)?.stop(); } catch {}
    }

    checkStuck() {
        if (this.now < this.nextStuckSampleTick) return;
        this.nextStuckSampleTick = this.now + STUCK_SAMPLE_INTERVAL;
        const entity = this.entity;
        if (!entity?.isValid) return;
        const position = { x: entity.location.x, y: entity.location.y, z: entity.location.z };
        if (!this.lastSamplePosition) {
            // First sample is the baseline: give the path finder time to start moving.
            this.lastSamplePosition = position;
            return;
        }
        const dx = position.x - this.lastSamplePosition.x;
        const dy = position.y - this.lastSamplePosition.y;
        const dz = position.z - this.lastSamplePosition.z;
        this.lastSamplePosition = position;
        if (Math.sqrt(dx * dx + dy * dy + dz * dz) >= STUCK_MOVE_THRESHOLD) return;

        // Give up on this drop and try the next nearest one.
        if (this.targetDrop?.isValid) this.markDropFailed(this.targetDrop);
        this.clearTarget();
        this.stopNavigation();
        this.acquireAndNavigate();
    }

    clearTarget() {
        this.targetDrop = null;
        this.lastSamplePosition = null;
    }

    checkStill() {
        let velocity;
        try { velocity = this.entity.getVelocity() ?? { x: 0, y: 0, z: 0 }; }
        catch { velocity = { x: 0, y: 0, z: 0 }; }
        const vx = Number(velocity.x) || 0;
        const vy = Number(velocity.y) || 0;
        const vz = Number(velocity.z) || 0;
        const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
        let still = speed < PickupItemsStepData.StillSpeedThreshold;
        if (!still) {
            let inWater = false;
            try { inWater = this.entity.isInWater === true || this.entity.isSwimming === true; } catch {}
            // Bobbing in water keeps a tiny vertical speed, so ignore it.
            if (inWater) {
                still = Math.hypot(vx, vz) <= WATER_STILL_HORIZONTAL_SPEED
                    && Math.abs(vy) <= WATER_STILL_VERTICAL_SPEED;
            }
        }
        if (still) this.stillTicks++;
        else this.stillTicks = 0;
        if (this.stillTicks >= PickupItemsStepData.StillTicksThreshold) {
            this.complete();
        }
    }

    onExit() {
        if (this.timeoutTriggered && this.targetDrop?.isValid) this.markDropFailed(this.targetDrop);
        this.stillTicks = 0;
        this.targetDrop = null;
        this.lastSamplePosition = null;
        if (this.distanceType === "far") this.stopNavigation();
    }

    constructor(...args) {
        super(...args);
        this.stillTicks = 0;
        this.distanceType = "near";
        this.failedDropIds = new Set();
        this.failedDrops = new Map();
        this.reachedDropIds = new Set();
        this.maxTicks = 0;
        this.targetDrop = null;
        this.nextNavTick = 0;
        this.nextStuckSampleTick = 0;
        this.lastSamplePosition = null;
    }
}

PickupItemsStep.definition = {
    identifier: "step:pickup_items",
    priority: PickupItemsStepData.Priority
};
