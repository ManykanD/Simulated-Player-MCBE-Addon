import { TicksPerSecond } from "@minecraft/server";
import { LocationVar } from "../Context/LocationVar.js";
import PathToRandomPointProcedureData from "../../data/player-brain/Procedures/PathToRandomPointProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";

const registry = [
    PathToNodeProcedure
];

/**
 * AI Players PathToRandomPointProcedure, rewritten for Simulated Player.
 * Still paths through PathNode (PathToNodeProcedure -> createPathNode).
 * The body walks with ArtificialPlayer.navigateToLocation from PathToTargetProcedure.
 */
export class PathToRandomPointProcedure extends Procedure {
    setSearchVolume(volume) {
        this.searchVolume = volume;
    }
    setOffsetInViewDirection(offset) {
        this.offsetInViewDirection = offset;
    }
    setOnSurfaceOnly(onSurfaceOnly) {
        this.onSurfaceOnly = onSurfaceOnly;
    }
    onEnter(memory) {
        // (game-test branch removed — simulated players never run inside a gametest)
        if (this.tryRestoreFromMemory(memory)) return;
        this.pathToNextRandomPoint();
    }
    tryRestoreFromMemory(memory) {
        if (!memory?.targetLocation) return false;
        this.currentTarget = V3.fromSerializedLocation(memory.targetLocation);
        if (!this.currentTarget.isLoaded()) return false;
        this.pathToTarget(this.currentTarget);
        return true;
    }
    createMemory() {
        if (!this.currentTarget) return undefined;
        return {
            targetLocation: this.currentTarget.toJSON()
        };
    }
    onSubstateComplete(_state) {
        this.pathToNextRandomPoint();
    }
    onSubstateFailure(_state) {
                this.pathToNextRandomPoint();
    }
    pathToNextRandomPoint() {
        const entityPos = this.context.getValue(LocationVar);
        const viewDirection = new V3(this.context.entity.getViewDirection()).setAxis("y", 0).normalize();
        const viewOffset = viewDirection.multiply(this.offsetInViewDirection);
        const volume = this.searchVolume.$.offset(entityPos).offset(viewOffset);
        const target = this.pickRandomPoint(volume);
        if (!target) {
                        return this.broadcastSignal("onFailure");
        }
        this.currentTarget = target;
        this.pathToTarget(target);
    }
    pathToTarget(target) {
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setPrimaryLocation(target);
        pathToNode.setWithinRadius(PathToRandomPointProcedureData.WithinRadius);
        this.setSubstate(pathToNode);
    }
    /**
     * Same search as AI Players: random point in the volume, getTopmostBlock
     * when surface-only. Capped so one tick does not stall the Simulated Player.
     */
    pickRandomPoint(volume) {
        const height = this.context.entity.location.y;
        // Match AI Players' full attempt budget. Random mining destinations
        // sit underground and often fall in an unloaded/solid subchunk; the
        // previous eight-attempt cap made the fallback fail too easily.
        for (let i = 0; i < PathToRandomPointProcedureData.MaxRandomPointAttempts; i++) {
            const target = volume.randomPoint().setDimension(overworld);
            if (!target.isLoaded()) continue;
            if (!this.onSurfaceOnly) return target;
            const surfaceBlock = overworld.getTopmostBlock(target, height);
            if (!surfaceBlock) continue;
            target.y = surfaceBlock.location.y + 1;
            if (target.inVolume(volume)) return target;
        }
        return null;
    }
    constructor(...args) {
        super(...args);
        this.timeoutDuration = 60 * TicksPerSecond;
        this.searchVolume = PathToRandomPointProcedureData.DefaultSearchVolume;
        this.offsetInViewDirection = 0;
        this.onSurfaceOnly = false;
        this.currentTarget = null;
    }
}
PathToRandomPointProcedure.definition = {
    identifier: "procedure:path_to_random_point",
    priority: PathToRandomPointProcedureData.Priority,
    registry,
    initialState: null
};
