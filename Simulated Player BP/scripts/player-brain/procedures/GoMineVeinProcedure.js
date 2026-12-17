import { system } from "@minecraft/server";
import GoMineVeinProcedureData from "../../data/player-brain/procedures/GoMineVeinProcedureData.js";
import FeatureCache from "../../feature-cache/FeatureCache.js";
import { createCachedProxy } from "../../helpers/CachedProxy.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { MineBlocksProcedure } from "./MineBlocksProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import { RecoverPathProcedure } from "./RecoverPathProcedure.js";
const registry = [
    PathToNodeProcedure,
    MineBlocksProcedure
];
export class GoMineVeinProcedure extends Procedure {
    setTargetVein(feature) {
        const featureType = FeatureCache.getFeatureType(feature.type);
        this.targetVein = featureType.ensureFeature(feature);
        this.targetVeinBlocks = [];
        if (!this.targetVein || this.targetVein?.isRemoved) {
            this.targetVein = null;
            return;
        }
        for (const v of this.targetVein.blocks){
            let block = BlockUtils.fromV3(v);
            if (!block) continue;
            block = createCachedProxy(block, new Map(Object.entries({
                location: v
            })));
            if (!BlockUtils.isMineable(block)) continue;
            this.targetVeinBlocks.push(block);
        }
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setPrimaryLocation(feature.root.$.grid());
    }
    onEnter(memory) {
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setWithinRadius(GoMineVeinProcedureData.WithinRadius);
        if (!this.targetVein) this.tryRestoreFromMemory(memory);
        this.setSubstate(this.getSubstate(PathToNodeProcedure));
    }
    onActiveTick() {
        if (this.currentSubstate?.is(PathToNodeProcedure)) this.whilePathing();
    }
    whilePathing() {
        if (system.currentTick - this.lastHighlightCheckTick < GoMineVeinProcedureData.HighlightCheckInterval) return;
        this.lastHighlightCheckTick = system.currentTick;
        this.trySkipToMining();
    }
    trySkipToMining() {
        if (!this.targetVein || !this.currentSubstate?.is(PathToNodeProcedure)) return;
        // Don't try skip to mining if currently recovering path
        if (this.context.stateComponent.hasActiveState(RecoverPathProcedure)) return;
        const entity = createCachedProxy(this.context.entity);
        const reach = GoMineVeinProcedureData.HighlightReachDistance;
        for (const block of this.targetVeinBlocks){
            if (!BlockUtils.canHighlightBlock(entity, block, reach)) continue;
            this.mineTargetVein();
            return;
        }
    }
    tryRestoreFromMemory(memory) {
        if (!memory?.targetId) return false;
        const feature = FeatureCache.getFeatureById(memory.targetId);
        if (!feature || feature.isRemoved || !feature.root) return false;
        if (!FeatureCache.isFeatureValid(feature)) return false;
        this.setTargetVein(feature);
        return true;
    }
    createMemory() {
        if (!this.targetVein) return undefined;
        return {
            targetId: this.targetVein.id
        };
    }
    onSubstateComplete(state) {
        if (state.is(PathToNodeProcedure)) {
            this.mineTargetVein();
        }
        if (state.is(MineBlocksProcedure)) {
            if (this.targetVein) FeatureCache.removeFeature(this.targetVein);
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
        }
    }
    onSubstateFailure(_state) {
                        this.broadcastSignal("onFailure");
    }
    mineTargetVein() {
        if (!this.targetVein) return;
        const mineBlocks = this.getSubstate(MineBlocksProcedure);
        mineBlocks.setBlocks(this.targetVeinBlocks);
        mineBlocks.setOwnDroppedItems(true);
        mineBlocks.setClearLeaves(this.targetVein.type === "tree");
        this.setSubstate(mineBlocks);
    }
    constructor(...args){
        super(...args);
        this.targetVein = null;
        this.targetVeinBlocks = [];
        this.lastHighlightCheckTick = 0;
    }
}
GoMineVeinProcedure.definition = {
    identifier: "procedure:go_mine_vein",
    priority: GoMineVeinProcedureData.Priority,
    registry,
    initialState: null
};

