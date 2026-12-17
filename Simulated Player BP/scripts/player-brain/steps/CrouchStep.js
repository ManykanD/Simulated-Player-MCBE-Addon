import { system } from "@minecraft/server";
import CrouchStepData from "../../data/player-brain/Steps/CrouchStepData.js";
import { Step } from "../Step.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { PlayerActions } from "./PlayerActions.js";

export class CrouchStep extends Step {
    onEnter() {
        this.crouchesDone = 0;
        this.crouchStartTick = 0;
        this.crouchEndTick = 0;
        this.isCrouched = false;
        this.startCrouch();
    }
    onExit(exitType) {
        if (exitType !== ExitType.Standard) return;
        this.endCrouch();
    }
    onActiveTick() {
        if (this.isCrouched && system.currentTick - this.crouchStartTick >= CrouchStepData.CrouchDuration) {
            this.endCrouch();
            return;
        }
        if (!this.isCrouched && system.currentTick - this.crouchEndTick >= CrouchStepData.TimeBetweenCrouches) {
            this.startCrouch();
        }
    }
    startCrouch() {
        PlayerActions.setSneaking(this.context, true);
        this.crouchStartTick = system.currentTick;
        this.isCrouched = true;
    }
    endCrouch() {
        PlayerActions.setSneaking(this.context, false);
        this.crouchEndTick = system.currentTick;
        this.isCrouched = false;
        this.crouchesDone++;
        if (this.crouchesDone >= CrouchStepData.NumberOfCrouches) {
            return this.broadcastSignal("onComplete");
        }
    }
    constructor(...args) {
        super(...args);
        this.crouchesDone = 0;
        this.crouchStartTick = 0;
        this.crouchEndTick = 0;
        this.isCrouched = false;
    }
}
CrouchStep.definition = {
    identifier: "step:crouch",
    priority: CrouchStepData.Priority
};
