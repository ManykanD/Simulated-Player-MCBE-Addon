import { system } from "@minecraft/server";
import PickupItemsStepData from "../../data/player-brain/steps/PickupItemsStepData.js";
import TryPickupItemsProcedureData from "../../data/player-brain/procedures/TryPickupItemsProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

const WALK_INTERVAL = 10;
const IGNORED_TAGS = ["spui:thrown", "spui:clutter", "simulated:thrown", "simulated:clutter"];

export class PickupItemsStep extends Step {
    setDistanceType(type) {
        this.distanceType = type === "far" ? "far" : "near";
    }

    onEnter() {
        this.timeoutDuration = this.distanceType === "far"
            ? PickupItemsStepData.FarTimeoutDuration
            : PickupItemsStepData.NearTimeoutDuration;
        this.nextWalkTick = 0;
        this.lastTargetId = null;
        this.nearestDropDistance = Infinity;
    }

    onActiveTick() {
        // SimulatedPlayers use native player pickup, so walk to drops until they
        // are within ordinary pickup range rather than pulling them in.
        if (this.distanceType === "far") this.walkToNearestDrop();

        if (this.distanceType === "far" && this.nearestDropDistance > TryPickupItemsProcedureData.PickupDistance) {
            this.stillTicks = 0;
            return;
        }

        let velocity;
        try { velocity = new V3(this.context.entity.getVelocity()); }
        catch { velocity = new V3(0, 0, 0); }
        if (velocity.length() < PickupItemsStepData.StillSpeedThreshold) this.stillTicks++;
        else this.stillTicks = 0;
        if (this.stillTicks >= PickupItemsStepData.StillTicksThreshold) {
            this.broadcastSignal("onComplete");
        }
    }

    walkToNearestDrop() {
        if (system.currentTick < this.nextWalkTick) return;
        this.nextWalkTick = system.currentTick + WALK_INTERVAL;

        const entity = this.context.entity;
        const bot = PlayerActions.bot(this.context);
        if (!entity?.isValid || !bot) return;

        let drops;
        try {
            drops = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                maxDistance: 16,
                excludeTags: IGNORED_TAGS
            });
        } catch { return; }

        let nearest = null;
        let nearestDistance = Infinity;
        for (const drop of drops) {
            if (!drop?.isValid) continue;
            const distance = PlayerActions.distanceTo(this.context, drop);
            if (distance < nearestDistance) {
                nearest = drop;
                nearestDistance = distance;
            }
        }

        if (!nearest) {
            this.lastTargetId = null;
            this.nearestDropDistance = Infinity;
            return;
        }

        this.nearestDropDistance = nearestDistance;

        // Let the game collect the drop once the player reaches native pickup range.
        if (nearestDistance <= TryPickupItemsProcedureData.PickupDistance) {
            try { bot.stopMoving?.(); } catch {}
            this.lastTargetId = nearest.id;
            return;
        }

        // Avoid restarting the navigation every tick; refresh at the same cadence
        // as AIP's movement step and use a valid [0, 1] speed.
        try {
            if (typeof bot.navigateToEntity === "function") {
                const result = bot.navigateToEntity(nearest, 1);
                if (result === false && typeof bot.navigateToLocation === "function") {
                    bot.navigateToLocation(nearest.location, 1);
                }
            } else if (typeof bot.navigateToLocation === "function") {
                bot.navigateToLocation(nearest.location, 1);
            }
        } catch {
            try {
                if (typeof bot.navigateToLocation === "function") bot.navigateToLocation(nearest.location, 1);
            } catch {}
        }
        this.lastTargetId = nearest.id;
    }

    onExit() {
        this.stillTicks = 0;
        if (this.distanceType === "far") {
            try { PlayerActions.bot(this.context)?.stopMoving?.(); } catch {}
        }
    }

    constructor(...args) {
        super(...args);
        this.stillTicks = 0;
        this.distanceType = "near";
        this.nextWalkTick = 0;
        this.lastTargetId = null;
        this.nearestDropDistance = Infinity;
    }
}

PickupItemsStep.definition = {
    identifier: "step:pickup_items",
    priority: PickupItemsStepData.Priority
};
