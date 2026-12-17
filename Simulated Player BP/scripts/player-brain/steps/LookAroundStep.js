import { system } from "@minecraft/server";
import LookAroundStepData from "../../data/player-brain/steps/LookAroundStepData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

const LOOK_INTERVAL = 40;
const LOOK_DISTANCE = 8;

export class LookAroundStep extends Step {
    onEnter() {
        this.nextLookTick = system.currentTick;
    }
    onActiveTick() {
        if (this.activeTicks >= LookAroundStepData.Duration) return this.broadcastSignal("onComplete");
        if (system.currentTick < this.nextLookTick) return;
        this.nextLookTick = system.currentTick + LOOK_INTERVAL + Math.floor(Math.random() * 30);
        this.lookSomewhereNew();
    }
    lookSomewhereNew() {
        const entity = this.context.entity;
        if (!entity) return;
        // Glance within 70 degrees of the current facing instead of anywhere.
        const yaw = (entity.getRotation().y + (Math.random() * 140 - 70)) * Math.PI / 180;
        const feet = entity.location;
        // Look at eye height, not chest height: anything lower makes the head
        // dip on every glance.
        PlayerActions.aim(this.context, {
            x: feet.x - Math.sin(yaw) * LOOK_DISTANCE,
            y: feet.y + 1.62,
            z: feet.z + Math.cos(yaw) * LOOK_DISTANCE
        });
    }
    constructor(...args) {
        super(...args);
        this.nextLookTick = 0;
    }
}
LookAroundStep.definition = {
    identifier: "step:look_around",
    priority: LookAroundStepData.Priority
};
