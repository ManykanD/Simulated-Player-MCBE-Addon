import { system } from "@minecraft/server";
import { NearestPlayerVar } from "../Context/NearestPlayerVar.js";
import { JumpStep } from "../Steps/JumpStep.js";
import { LookAroundStep } from "../Steps/LookAroundStep.js";
import { WanderStep } from "../Steps/WanderStep.js";
import BoredProcedureData from "../../data/player-brain/Procedures/BoredProcedureData.js";
import { Procedure } from "../Procedure.js";
import { PathToPlayerProcedure } from "./PathToPlayerProcedure.js";
import { MathUtil } from "../../utils/MathUtil.js";
const registry = [
    JumpStep,
    LookAroundStep,
    PathToPlayerProcedure,
    WanderStep
];
export class BoredProcedure extends Procedure {
    onEnter() {
                this.pickRandomSubstate();
    }
    onSubstateComplete(_state) {
        // Wait a tick before selecting next state
        system.runTimeout(()=>this.pickRandomSubstate(), 1);
    }
    onSubstateFailure(_state) {
                        this.broadcastSignal("onFailure");
    }
    pickRandomSubstate() {
        const choice = MathUtil.getWeightedRandom(BoredProcedureData.StateWeights);
        switch(choice){
            case "jump":
                this.startJump();
                break;
            case "lookAround":
                this.startLookAround();
                break;
            case "pathToPlayer":
                this.startPathToPlayer();
                break;
            case "wander":
                this.startWander();
                break;
        }
    }
    startJump() {
        const bigBrain = this.context.stateComponent;
        if (bigBrain.isAllowedToJump?.() === false) return this.startWander();
        const jumpStep = this.getSubstate(JumpStep);
        jumpStep.setShouldCrouch(Math.random() < BoredProcedureData.JumpCrouchChance);
        jumpStep.setShouldSwing(Math.random() < BoredProcedureData.JumpSwingChance);
        this.setSubstate(jumpStep);
    }
    startLookAround() {
        this.setSubstate(this.getSubstate(LookAroundStep));
    }
    startPathToPlayer() {
        const pathToPlayer = this.getSubstate(PathToPlayerProcedure);
        pathToPlayer.setWithinRadius(BoredProcedureData.PathToPlayerWithinRadius);
        const nearestPlayer = this.context.getValue(NearestPlayerVar);
        if (!nearestPlayer) return this.startWander();
        pathToPlayer.setPlayer(nearestPlayer.entity);
        this.setSubstate(pathToPlayer);
    }
    startWander() {
        const wanderStep = this.getSubstate(WanderStep);
        wanderStep.setShouldSprint(Math.random() < BoredProcedureData.WanderSprintChance);
        this.setSubstate(wanderStep);
    }
}
BoredProcedure.definition = {
    identifier: "procedure:bored",
    priority: BoredProcedureData.Priority,
    registry,
    initialState: null
};

