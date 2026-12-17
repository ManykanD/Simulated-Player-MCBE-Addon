import { system } from "@minecraft/server";
import JumpStepData from "../../data/player-brain/steps/JumpStepData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Step } from "../Step.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { PlayerActions } from "./PlayerActions.js";

export class JumpStep extends Step {
    setShouldCrouch(shouldCrouch) {
        this.shouldCrouch = shouldCrouch;
    }
    setShouldSwing(shouldSwing) {
        this.shouldSwing = shouldSwing;
    }
    onEnter() {
        this.jumpsPerformed = 0;
        this.lastJumpTick = 0;
        if (this.shouldCrouch) PlayerActions.setSneaking(this.context, true);
        this.performJump();
    }
    onExit(exitType) {
        if (exitType !== ExitType.Standard) return;
        PlayerActions.setSneaking(this.context, false);
    }
    onActiveTick() {
        if (system.currentTick - this.lastJumpTick < JumpStepData.TimeBetweenJumps) return;
        this.performJump();
    }
    performJump() {
        this.jumpsPerformed++;
        if (this.jumpsPerformed > JumpStepData.NumberOfJumps) {
            return this.broadcastSignal("onComplete");
        }
        this.lastJumpTick = system.currentTick;
        // The player's own jump goes through the engine's movement, which keeps
        // air control and collision. Impulses are ignored on players.
        if (PlayerActions.jump(this.context)) return;
        this.context.entity.clearVelocity();
        this.context.entity.applyImpulse(new V3(0, JumpStepData.JumpImpulseStrength, 0));
    }
    constructor(...args) {
        super(...args);
        this.shouldCrouch = false;
        this.shouldSwing = false;
        this.jumpsPerformed = 0;
        this.lastJumpTick = 0;
    }
}
JumpStep.definition = {
    identifier: "step:jump",
    priority: JumpStepData.Priority
};
