import MineBlocksProcedureData from "../../data/player-brain/procedures/MineBlocksProcedureData.js";
import { Procedure } from "../Procedure.js";
import { LocationVar } from "../context/LocationVar.js";
import SPBData from "../../data/SPBData.js";
import FeatureCacheData from "../../data/FeatureCacheData.js";
import MiningHelper from "../../helpers/MiningHelper.js";
import V3 from "../../helpers/vectors/V3.js";
import RotationHelper from "../../helpers/RotationHelper.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { MineBlockProcedure } from "./MineBlockProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
const LEAF_TYPES = new Set(FeatureCacheData.TreeLeafTypes);
/** Times the same blocking leaf may be targeted before falling back to the old behaviour. */
const MAX_LEAF_ATTEMPTS = 3;
const registry = [
    MineBlockProcedure,
    PathToNodeProcedure
];
export class MineBlocksProcedure extends Procedure {
    setCanPlaceBlocks(canPlace) {
        this.canPlaceBlocks = canPlace;
    }
    setOwnDroppedItems(value) {
        this.ownDroppedItems = value;
    }
    /** When true, leaves between the bot and the next block are broken first (used for trees). */
    setClearLeaves(value) {
        this.clearLeaves = value;
    }
    /** The first leaf block between the bot's eyes and this block, or null. */
    findBlockingLeaf(block) {
        const loc = this.context.getValue(LocationVar);
        const eye = { x: loc.x, y: loc.y + SPBData.EyeLevel, z: loc.z };
        const c = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
        const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist === 0) return null;
        let hit;
        try {
            hit = (block.dimension ?? overworld).getBlockFromRay(eye, { x: dx / dist, y: dy / dist, z: dz / dist }, {
                includeLiquidBlocks: false,
                includePassableBlocks: false,
                maxDistance: dist + 1
            });
        } catch { return null; }
        const hb = hit?.block;
        if (!hb?.isValid) return null;
        const same = hb.location.x === block.location.x && hb.location.y === block.location.y && hb.location.z === block.location.z;
        if (same || !LEAF_TYPES.has(hb.typeId)) return null;
        // Give up on a leaf that keeps failing so the bot falls back to mining the log directly.
        const key = hb.location.x + "," + hb.location.y + "," + hb.location.z;
        const attempts = (this.leafAttempts.get(key) ?? 0) + 1;
        this.leafAttempts.set(key, attempts);
        return attempts > MAX_LEAF_ATTEMPTS ? null : hb;
    }
    setBlocks(blocks, force = false) {
        if (this.isActive && !force) return;
        this.blocks = blocks;
        this.minedLocations.clear();
    }
    onEnter(memory) {
                this.targetBlock = null;
        this.lastMinedBlock = null;
        this.minedLocations.clear();
        this.leafAttempts.clear();
        if (memory) this.restoreMemory(memory);
        this.purgeInvalidBlocks();
        if (!this.blocks.length && !this.targetBlock) return this.broadcastSignal("onComplete");
        if (this.targetBlock) {
            if (BlockUtils.canHighlightBlock(this.context.entity, this.targetBlock)) this.mineTargetBlock();
            else this.pathToTargetBlock();
        } else {
            this.setNextTargetBlock();
        }
    }
    restoreMemory(memory) {
        if (this.blocks.length > 0) return;
        for (const json of memory.blocks ?? []){
            const block = BlockUtils.fromV3(V3.fromSerializedLocation(json));
            if (!block) continue;
            this.blocks.push(block);
        }
        for (const json of memory.minedLocations ?? []){
            this.minedLocations.add(V3.fromSerializedLocation(json).toString());
        }
        if (memory.targetBlock) this.targetBlock = BlockUtils.fromV3(V3.fromSerializedLocation(memory.targetBlock));
    }
    purgeInvalidBlocks() {
        this.blocks = this.blocks.filter((b)=>b?.isValid);
        if (this.targetBlock && !this.targetBlock.isValid) this.targetBlock = null;
    }
    createMemory() {
        const blocks = this.blocks.filter((b)=>b?.isValid).map((b)=>V3.fromBlock(b, overworld).toJSON());
        const minedLocations = [
            ...this.minedLocations
        ].map((s)=>V3.fromString(s).toJSON());
        if (!this.targetBlock?.isValid) return {
            blocks,
            minedLocations,
            targetBlock: null
        };
        const targetBlock = V3.fromBlock(this.targetBlock, overworld).toJSON();
        return {
            blocks,
            minedLocations,
            targetBlock
        };
    }
    onActiveTick() {
        if (!this.targetBlock?.isValid) this.setNextTargetBlock();
        if (this.currentSubstate?.is(PathToNodeProcedure)) this.whilePathing();
        if (this.targetBlock === null) this.setNextTargetBlock();
        else if (!this.currentSubstate?.is(PathToNodeProcedure)) RotationHelper.lookAtBlock(this.context.entity, this.targetBlock);
    }
    whilePathing() {
        if (this.activeTicks % MineBlocksProcedureData.CanHighlightCheckDuration !== 0) return;
        if (BlockUtils.canHighlightBlock(this.context.entity, this.targetBlock)) this.onSubstateComplete(this.currentSubstate);
        else if (this.targetBlock?.isAir) this.setNextTargetBlock();
    }
    setNextTargetBlock() {
        const nextBlock = this.selectNextBlock();
        // A leaf in the way is mined first; the block stays in this.blocks and is picked next.
        const leaf = nextBlock && this.clearLeaves ? this.findBlockingLeaf(nextBlock) : null;
        this.setTargetBlock(leaf ?? nextBlock);
    }
    setTargetBlock(block) {
        this.targetBlock = block;
        if (!block) return this.complete();
        const index = this.blocks.indexOf(block);
        if (index !== -1) this.blocks.splice(index, 1);
        RotationHelper.lookAtBlock(this.context.entity, block);
        const canHighlightBlock = BlockUtils.canHighlightBlock(this.context.entity, block);
        if (canHighlightBlock) this.mineTargetBlock();
        else this.pathToTargetBlock();
    }
    mineTargetBlock() {
        if (!this.targetBlock) return;
        const mineBlock = this.getSubstate(MineBlockProcedure);
        mineBlock.setBlock(this.targetBlock);
        mineBlock.setOwnDroppedItems(this.ownDroppedItems);
        this.setSubstate(mineBlock);
    }
    pathToTargetBlock() {
        if (!this.targetBlock) return;
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setPrimaryLocation(V3.fromBlock(this.targetBlock, overworld).grid());
        pathToNode.setCanPlaceBlocks(this.canPlaceBlocks);
        this.setSubstate(pathToNode);
    }
    onSubstateComplete(state) {
        if (state.is(PathToNodeProcedure)) this.mineTargetBlock();
        if (state.is(MineBlockProcedure)) {
            this.lastMinedBlock = this.targetBlock;
            if (this.targetBlock) this.minedLocations.add(V3.fromBlock(this.targetBlock, overworld).toString());
            this.setSubstate(null);
            if (this.blocks.length > 0) this.setNextTargetBlock();
            else this.complete();
        }
    }
    onSubstateFailure(state) {
                if (state.is(MineBlockProcedure)) {
            if (this.targetBlock) this.blocks.push(this.targetBlock);
            this.setSubstate(null);
            this.setNextTargetBlock();
            return;
        }
                this.broadcastSignal("onFailure");
    }
    selectNextBlock() {
        if (!this.blocks.length) return null;
        const entityLocation = this.context.getValue(LocationVar);
        const eyeLocation = entityLocation.$.add(0, SPBData.EyeLevel, 0);
        const searchLocation = this.lastMinedBlock ? V3.fromBlock(this.lastMinedBlock, overworld) : eyeLocation;
        let candidates = this.blocks;
        // Filter out invalid blocks
        candidates = candidates.filter((b)=>b?.isValid);
        if (!candidates.length) return null;
        // Filter out blocks that have already been mined
        candidates = candidates.filter((b)=>!this.minedLocations.has(V3.fromBlock(b, overworld).toString()));
        if (!candidates.length) return null;
        // Sort candidates by distance to the entity's eye location or previous location
        candidates = BlockUtils.sortBlocksByDistance(searchLocation, candidates);
        // Find the first visible block or first mineable block if none are visible
        let firstMineableBlock = null;
        for (const block of candidates){
            if (!MiningHelper.isMineableByAIP(block, this.context.entity)) continue;
            if (!firstMineableBlock) firstMineableBlock = block;
            if (BlockUtils.isBlockVisible(eyeLocation, block)) return block;
        }
        return firstMineableBlock;
    }
    complete() {
        this.targetBlock = null;
        this.setSubstate(null);
        this.broadcastSignal("onComplete");
    }
    constructor(...args){
        super(...args);
        this.blocks = [];
        this.minedLocations = new Set();
        this.targetBlock = null;
        this.lastMinedBlock = null;
        this.canPlaceBlocks = true;
        this.ownDroppedItems = false;
        this.clearLeaves = false;
        this.leafAttempts = new Map();
    }
}
MineBlocksProcedure.definition = {
    identifier: "procedure:mine_blocks",
    priority: MineBlocksProcedureData.Priority,
    registry,
    initialState: null
};

