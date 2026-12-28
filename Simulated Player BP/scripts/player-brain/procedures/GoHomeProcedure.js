import { TicksPerSecond } from "@minecraft/server";
import { NearestHomeVar } from "../context/NearestHomeVar.js";
import GoHomeProcedureData from "../../data/player-brain/procedures/GoHomeProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
const registry = [
    PathToNodeProcedure
];
export class GoHomeProcedure extends Procedure {
    onEnter() {
                const nearestHome = this.context.getValue(NearestHomeVar);
        if (!nearestHome) { this._defer = "onFailure"; return; }
        if (nearestHome.distance <= GoHomeProcedureData.HomeWithinRadius) { this._defer = "onComplete"; return; }
        this.navigateToHome(nearestHome.entity);
    }
    onActiveTick() {
        if (this._defer) { const signal = this._defer; this._defer = null; return this.broadcastSignal(signal); }

        if (this.activeTicks % GoHomeProcedureData.HomeCheckInterval !== 0) return;
        const nearestHome = this.context.getValue(NearestHomeVar);
        if (this.homeEntity?.id === nearestHome?.entity.id) return;
        if (!nearestHome) { return this.broadcastSignal("onFailure"); }
        this.navigateToHome(nearestHome.entity);
    }
    navigateToHome(entity) {
        const homeLocation = V3.fromEntity(entity, entity.dimension ?? overworld);
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setPrimaryLocation(homeLocation);
        pathToNode.setWithinRadius(GoHomeProcedureData.HomeWithinRadius);
        pathToNode.setCanBreakBlocks(false);
        pathToNode.setCanPlaceBlocks(true);
        this.setSubstate(pathToNode);
        this.homeEntity = entity;
    }
    onSubstateComplete() {
        this.broadcastSignal("onComplete");
    }
    onSubstateFailure() {
                        this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.timeoutDuration = 30 * TicksPerSecond;
        this.homeEntity = null;
    }
}
GoHomeProcedure.definition = {
    identifier: "procedure:go_home",
    priority: GoHomeProcedureData.Priority,
    registry,
    initialState: null
};

