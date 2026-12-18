import { NearestPlayerIsRidingVar } from "../context/NearestPlayerIsRidingVar.js";
import PathToPlayerProcedureData from "../../data/player-brain/procedures/PathToPlayerProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
const registry = [
    PathToNodeProcedure
];
export class PathToPlayerProcedure extends Procedure {
    setPlayer(player) {
        this.player = player;
    }
    setWithinRadius(radius) {
        this.withinRadius = radius;
    }
    setShouldSprint(shouldSprint) {
        this.shouldSprint = shouldSprint;
    }
    onEnter() {
                if (!this.player) return this.broadcastSignal("onComplete");
        this.getSubstate(PathToNodeProcedure).setWithinRadius(this.withinRadius ?? PathToPlayerProcedureData.WithinRadius);
        this.updateTargetLocation();
        if (this.shouldSprint) {
            this.addSprintEffect();
        }
    }
    onExit(exitType) {
        if (exitType !== ExitType.Standard) return;
        this.context.entity.removeEffect("minecraft:speed");
        /* SimulatedPlayer tracks sprint via the body, not a property */
    }
    addSprintEffect() {
        //Apply sprint for max ticks to ensure it stays active for the duration of the procedure
        this.context.entity.addEffect("minecraft:speed", 20000000, {
            amplifier: PathToPlayerProcedureData.SprintSpeedAmplifier,
            showParticles: false
        });
        /* SimulatedPlayer tracks sprint via the body, not a property */
    }
    onActiveTick() {
        if (!this.player?.isValid) return this.broadcastSignal("onComplete");
        this.updateTargetLocation();
    }
    updateTargetLocation() {
        const isRiding = this.context.getValue(NearestPlayerIsRidingVar);
        const yOffset = isRiding ? PathToPlayerProcedureData.NodeOffsetWhileRiding : 0.5;
        const location = V3.fromEntity(this.player, overworld).grid().add(0, yOffset, 0);
        this.getSubstate(PathToNodeProcedure).setPrimaryLocation(location);
    }
    onSubstateComplete(_state) {
        this.broadcastSignal("onComplete");
    }
    onSubstateFailure(_state) {
                this.context.entity.getMobComponent?.("BigBrainComponent")?.tryTeleportToNearestPlayer?.();
        this.broadcastSignal("onComplete");
    }
    constructor(...args){
        super(...args);
        this.player = null;
        this.withinRadius = null;
        this.shouldSprint = false;
    }
}
PathToPlayerProcedure.definition = {
    identifier: "procedure:path_to_player",
    priority: PathToPlayerProcedureData.Priority,
    registry,
    initialState: PathToNodeProcedure
};

