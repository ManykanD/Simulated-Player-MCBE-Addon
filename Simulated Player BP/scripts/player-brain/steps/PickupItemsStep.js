import PickupItemsStepData from "../../data/player-brain/steps/PickupItemsStepData.js";
import TryPickupItemsProcedureData from "../../data/player-brain/procedures/TryPickupItemsProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

const NAVIGATION_GROUP = "procedure:path_to_target";
const DROP_SEARCH_RADIUS = 16;
const IGNORED_ITEM_TAGS = ["simulated:thrown", "simulated:clutter"];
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
        this.timeoutDuration = this.distanceType === "far"
            ? PickupItemsStepData.FarTimeoutDuration
            : PickupItemsStepData.NearTimeoutDuration;
        this.stillTicks = 0;
        this.failedDropIds = new Set();
        this.targetDrop = null;
        this.nextNavTick = 0;
        this.nextStuckSampleTick = 0;
        this.lastSamplePosition = null;
        if (this.distanceType === "far") this.acquireAndNavigate();
    }

    onActiveTick() {
        if (this.distanceType === "far") this.updateFarPickup();
        else this.checkStill();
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

    /** Walk to the drop with the same navigation adapter as PathToTargetProcedure. */
    startNavigation(drop, force) {
        const entity = this.entity;
        if (!entity?.isValid || !drop?.isValid) return;
        const goal = drop.location;
        const group = entity.getMobComponent?.("GroupComponent");
        if (group?.groups?.has?.(NAVIGATION_GROUP)) {
            group.add(NAVIGATION_GROUP, {
                target: drop,
                goal: goal ? { x: goal.x, y: goal.y, z: goal.z } : null,
                speed: 1,
                force
            });
            return;
        }

        // Fallback for entities without the script-side group adapter.
        const controller = this.context.controller?.entity === entity
            ? this.context.controller
            : entity;
        try {
            if (typeof controller.navigateToEntity === "function") {
                controller.navigateToEntity(drop, 1);
                return;
            }
        } catch {}
        try {
            if (goal && typeof controller.navigateToLocation === "function") {
                controller.navigateToLocation({ x: goal.x, y: goal.y, z: goal.z }, 1);
            }
        } catch {}
    }

    stopNavigation() {
        const entity = this.entity;
        try { entity?.getMobComponent?.("GroupComponent")?.remove?.(NAVIGATION_GROUP); } catch {}
        const controller = this.context.controller?.entity === entity ? this.context.controller : entity;
        try { controller?.stopMoving?.(); } catch {}
        if (controller !== entity) { try { entity?.stopMoving?.(); } catch {} }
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
        if (this.targetDrop?.isValid) this.failedDropIds?.add(this.targetDrop.id);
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
        try { velocity = new V3(this.entity.getVelocity()); }
        catch { velocity = new V3(0, 0, 0); }
        if (velocity.length() < PickupItemsStepData.StillSpeedThreshold) this.stillTicks++;
        else this.stillTicks = 0;
        if (this.stillTicks >= PickupItemsStepData.StillTicksThreshold) {
            this.complete();
        }
    }

    onExit() {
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
