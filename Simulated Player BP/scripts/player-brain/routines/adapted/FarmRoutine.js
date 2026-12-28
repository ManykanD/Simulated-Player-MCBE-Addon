import { system } from "@minecraft/server";
import FarmRoutineData from "../../../data/player-brain/routines/FarmRoutineData.js";
import { FarmProcedure } from "../../procedures/FarmProcedure.js";
import { Routine } from "../../Routine.js";

const registry = [FarmProcedure];

export class FarmRoutine extends Routine {
    computeScore() {
        const now = system.currentTick;
        if (now < this.nextScanTick) return this.hasMatureCrop ? FarmRoutineData.BaseScore : 0;
        this.nextScanTick = now + FarmRoutineData.ScanInterval;
        this.hasMatureCrop = Boolean(FarmProcedure.findNearestMatureCrop(this.context.entity));
        return this.hasMatureCrop ? FarmRoutineData.BaseScore : 0;
    }

    onSubstateComplete() {
        this.nextScanTick = system.currentTick + FarmRoutineData.CooldownTicks;
        this.hasMatureCrop = false;
        this.complete();
    }

    onSubstateFailure() {
        this.nextScanTick = system.currentTick + FarmRoutineData.CooldownTicks;
        this.hasMatureCrop = false;
        this.complete();
    }

    constructor(...args) {
        super(...args);
        this.nextScanTick = 0;
        this.hasMatureCrop = false;
    }
}

FarmRoutine.definition = {
    identifier: "routine:farm",
    priority: FarmRoutineData.Priority,
    registry,
    initialState: FarmProcedure,
};