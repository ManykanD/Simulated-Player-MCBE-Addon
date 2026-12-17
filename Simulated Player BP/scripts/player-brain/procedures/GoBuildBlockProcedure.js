import { LocationVar } from "../context/LocationVar.js";
import SPBData from "../../data/SPBData.js";
import GoBuildBlockProcedureData from "../../data/player-brain/procedures/GoBuildBlockProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { BuildBlockProcedure } from "./BuildBlockProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import Grid from "../../library/Grid.js";
const registry = [
    PathToNodeProcedure,
    BuildBlockProcedure
];
export class GoBuildBlockProcedure extends Procedure {
    setIsInHome(isInHome) {
        this.isInHome = isInHome;
    }
    setPermutation(permutation) {
        if (this.isActive) return;
        this.permutation = permutation;
    }
    setRemoveFromInventory(shouldRemove) {
        if (this.isActive) return;
        this.removeFromInventory = shouldRemove;
    }
    onEnter(_memory) {
                if (!this.permutation) return this.broadcastSignal("onComplete");
        this.failedLocations.clear();
        this.tryGoBuildBlock();
    }
    tryGoBuildBlock() {
        const entity = this.context.entity;
        // A few candidates per call keeps the search cost bounded.
        for (let tries = 0; tries < 4; tries++) {
            this.location = null;
            const target = this.findBestValidPlacementLocation();
            if (!target) break;
            this.location = target.grid();
            this.targetCell = { x: Math.floor(target.x), y: Math.floor(target.y), z: Math.floor(target.z) };
            const build = this.getSubstate(BuildBlockProcedure);
            build.setPermutation(this.permutation);
            build.setLocation(target);
            build.setRemoveFromInventory(this.removeFromInventory);
            if (this.canPlaceFromHere()) return this.setSubstate(build);

            const stand = new Grid(entity.dimension).findPlacementStand(entity.location, this.targetCell);
            if (!stand) {
                this.failedLocations.add(this.location.$.floor().toString(undefined, false));
                continue;
            }
            const path = this.getSubstate(PathToNodeProcedure);
            path.setPrimaryLocation(new V3(Grid.center(stand.cell)).setDimension(overworld));
            path.setWithinRadius(0.8);
            path.setCanBreakBlocks(!this.isInHome);
            path.setCanPlaceBlocks(true);
            return this.setSubstate(path);
        }
        this.malfunction();
    }
    canPlaceFromHere() {
        const entity = this.context.entity;
        if (!entity.isOnGround || !this.targetCell) return false;
        if (Grid.overlaps(entity.location, this.targetCell)) return false;
        return Grid.placementFaces(entity.dimension, entity.location, this.targetCell).length > 0;
    }
    onActiveTick() {
        if (this.currentSubstate?.is(PathToNodeProcedure)) return this.whilePathing();
    }
    onExit(_exitType) {
        this.failedLocations.clear();
    }
    whilePathing() {
        if (this.activeTicks % GoBuildBlockProcedureData.CanHighlightCheckDuration !== 0) return;
        if (this.canPlaceFromHere()) this.onSubstateComplete(this.currentSubstate);
    }
    //Finds a location that can support placement, prioritizing locations in front of the entity.
    findBestValidPlacementLocation() {
        const entity = this.context.entity;
        const entityLocation = this.context.getValue(LocationVar).clone();
        const forward = new V3(entity.getViewDirection()).setAxis("y", 0).dominant().normalize();
        const radius = GoBuildBlockProcedureData.SearchRadius;
        const baseY = Math.floor(entityLocation.y);
        const { min: minY, max: maxY } = entity.dimension.heightRange;
        const flooredEntityLocation = entityLocation.clone().floor();
        const candidates = [];
        for(let dx = -radius; dx <= radius; dx++){
            for(let dz = -radius; dz <= radius; dz++){
                const horizontalDist = Math.sqrt(dx * dx + dz * dz);
                const forwardDot = horizontalDist > 0 ? (dx * forward.x + dz * forward.z) / horizontalDist : 0;
                for(let dy = -radius; dy <= radius; dy++){
                    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (distance === 0) continue;
                    const candidateY = baseY + dy;
                    if (candidateY < minY || candidateY > maxY) continue;
                    // Forward direction is prioritized, then distance
                    const score = forwardDot * 2 - distance / radius;
                    const location = {
                        x: flooredEntityLocation.x + dx,
                        y: flooredEntityLocation.y + dy,
                        z: flooredEntityLocation.z + dz
                    };
                    candidates.push({
                        location,
                        score
                    });
                }
            }
        }
        // As canSupportPlacement is a relatively expensive check, we sort candidates by score first and then check for support in that order.
        candidates.sort((a, b)=>b.score - a.score);
        for (const candidate of candidates){
            const location = new V3(candidate.location);
            if (this.failedLocations.has(location.toString(undefined, false))) continue;
            if (this.canSupportPlacement(location)) {
                return location.setDimension(overworld);
            }
        }
        return null;
    }
    canSupportPlacement(candidateLocation) {
        const block = BlockUtils.fromV3(candidateLocation);
        if (!BlockUtils.isOverrideable(block?.permutation)) return false;
        const belowBlock = BlockUtils.fromV3(candidateLocation.$.add(0, -1, 0));
        if (!belowBlock) return false;
        const belowTypeId = belowBlock.typeId;
        if (GoBuildBlockProcedureData.ExcludedBlocksForPlacement.includes(belowTypeId)) return false;
        if (BlockUtils.isOverrideable(belowBlock?.permutation, belowTypeId)) return false;
        if (this.isInHome) {
            //When at home, location needs to be reachable since blocks can't be mined
            const eyeLocation = V3.fromEntity(this.context.entity, overworld).add(0, SPBData.EyeLevel, 0);
            if (!BlockUtils.isBlockVisible(eyeLocation, belowBlock)) return false;
        }
        return true;
    }
    onSubstateComplete(_state) {
        if (_state.is(PathToNodeProcedure)) {
            this.setSubstate(this.getSubstate(BuildBlockProcedure));
        }
        if (_state.is(BuildBlockProcedure)) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
        }
    }
    onSubstateFailure(_state) {
                if (this.location) this.failedLocations.add(this.location.$.floor().toString(undefined, false));
        if (this.failedLocations.size > GoBuildBlockProcedureData.MaxFailedLocations) {
            this.malfunction();
        } else {
            this.setSubstate(null);
            this.tryGoBuildBlock();
        }
    }
    malfunction() {
        this.setSubstate(null);
                this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.location = null;
        this.permutation = null;
        this.removeFromInventory = false;
        this.targetCell = null;
        this.isInHome = false;
        this.failedLocations = new Set();
    }
}
GoBuildBlockProcedure.definition = {
    identifier: "procedure:go_build_block",
    priority: GoBuildBlockProcedureData.Priority,
    registry,
    initialState: null
};

