import PickupItemsStepData from "../../data/player-brain/steps/PickupItemsStepData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Step } from "../Step.js";

export class PickupItemsStep extends Step {
    setDistanceType(type) {
        this.distanceType = type === "far" ? "far" : "near";
    }

    onEnter() {
        this.timeoutDuration = this.distanceType === "far"
            ? PickupItemsStepData.FarTimeoutDuration
            : PickupItemsStepData.NearTimeoutDuration;
        this.stillTicks = 0;
    }

    onActiveTick() {
        // Navigation is done by PathToTargetProcedure. Wait until the bot is
        // still so the game's native player pickup can collect the drop.
        let velocity;
        try { velocity = new V3(this.context.entity.getVelocity()); }
        catch { velocity = new V3(0, 0, 0); }
        if (velocity.length() < PickupItemsStepData.StillSpeedThreshold) this.stillTicks++;
        else this.stillTicks = 0;
        if (this.stillTicks >= PickupItemsStepData.StillTicksThreshold) {
            this.broadcastSignal("onComplete");
        }
    }

    onExit() {
        this.stillTicks = 0;
    }

    constructor(...args) {
        super(...args);
        this.stillTicks = 0;
        this.distanceType = "near";
    }
}

PickupItemsStep.definition = {
    identifier: "step:pickup_items",
    priority: PickupItemsStepData.Priority
};
