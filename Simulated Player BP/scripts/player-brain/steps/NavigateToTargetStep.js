import { system } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import NavigateToTargetStepData from "../../data/player-brain/steps/NavigateToTargetStepData.js";
import { Step } from "../Step.js";

export class NavigateToTargetStep extends Step {
    static definition = { identifier: "step:navigate_to_target", priority: NavigateToTargetStepData.Priority };

    onEnter(_memory) {
        this.positionSamples = [];
        this.warmupStartTick = system.currentTick;
    }

    onActiveTick() {
        if (system.currentTick - this.warmupStartTick < NavigateToTargetStepData.WarmupDuration) return;
        if (this.activeTicks % NavigateToTargetStepData.PositionSampleInterval === 0) this.samplePositionAndCheckIfStuck();
    }

    samplePositionAndCheckIfStuck() {
        const position = this.context.getValue(LocationVar)?.clone?.();
        if (!position) return;
        this.positionSamples.push(position);
        if (this.positionSamples.length < NavigateToTargetStepData.PositionSampleSize) return;

        const oldestPosition = this.positionSamples.shift();
        const distances = this.positionSamples.map(sample => sample.distance(oldestPosition));
        const maxDistance = Math.max(...distances);
        const entity = this.context.entity;
        // SimulatedPlayers do not receive the custom-mob MovementComponent.
        const isSwimming = entity?.isInWater === true || entity?.isSwimming === true;
        if (maxDistance < NavigateToTargetStepData.StuckDistanceThreshold && !isSwimming) this.onStuck();
    }

    onStuck() {
        this.positionSamples = [];
        this.warmupStartTick = system.currentTick;
        this.broadcastSignal("onStuck");
    }

    constructor(...args) {
        super(...args);
        this.positionSamples = [];
        this.warmupStartTick = 0;
    }
}
