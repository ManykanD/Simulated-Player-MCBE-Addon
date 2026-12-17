import { system } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import { NearestTreeFeatureVar } from "../context/nearest-feature/NearestTreeFeatureVar.js";
import { NearestPlayerVar } from "../context/NearestPlayerVar.js";
import { PillarBlockLocationsVar } from "../context/PillarBlockLocationsVar.js";
import GoLoggingProcedureData from "../../data/player-brain/procedures/GoLoggingProcedureData.js";
import FeatureCacheData from "../../data/FeatureCacheData.js";
import FeatureCache from "../../feature-cache/FeatureCache.js";
import { createCachedProxy } from "../../helpers/CachedProxy.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { GoMineVeinProcedure } from "./GoMineVeinProcedure.js";
import { MineBlocksProcedure } from "./MineBlocksProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import { PathToRandomPointProcedure } from "./PathToRandomPointProcedure.js";

// Match AI Players: when no tree is cached, keep exploring random surface
// points until the feature cache discovers one.
const registry = [
    GoMineVeinProcedure,
    MineBlocksProcedure,
    PathToRandomPointProcedure
];

export class GoLoggingProcedure extends Procedure {
    setMaxFeatureDistanceFromPlayer(distance) {
        this.maxFeatureDistanceFromPlayer = distance;
    }

    setCanRandomSearch(canSearch) {
        this.canRandomSearch = canSearch === true;
    }

    onEnter(memory) {
        this.tryRestoreFromMemory(memory);
        // Target selection is deferred to onActiveTick to avoid a deep
        // synchronous transition chain during RootState activation.
    }

    getRelevantFeatureTypes() {
        return ["tree"];
    }

    tryRestoreFromMemory(memory) {
        if (!memory?.targetId) return false;
        const feature = FeatureCache.getFeatureById(memory.targetId);
        if (!feature) return false;
        if (!FeatureCache.isFeatureValid(feature)) return false;
        if (FeatureCache.isFeatureLockedByOther(feature, this.context.entity.id)) return false;
        if (!this.isWithinMaxDistanceFromPlayer(feature)) return false;
        this.setVein(feature);
        return true;
    }

    createMemory() {
        if (!this.currentTarget) return undefined;
        return { targetId: this.currentTarget.id };
    }

    setCurrentTarget(feature) {
        const entityId = this.context.entity.id;
        if (this.currentTarget?.lockedBy === entityId) this.currentTarget.lockedBy = null;
        this.currentTarget = feature;
        if (feature) feature.lockedBy = entityId;
    }

    onExit() {
        this.setCurrentTarget(null);
    }

    onSubstateComplete(state) {
        if (state.is(GoMineVeinProcedure)) {
            this.tryCleanUpPillarBlocks();
        } else if (state.is(MineBlocksProcedure)) {
            this.setCurrentTarget(null);
            this.broadcastSignal("onComplete");
        }
    }

    onSubstateFailure() {
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }

    onActiveTick() {
        if (this.pendingTargetSelection || (!this.currentTarget && !this.currentSubstate)) {
            this.pendingTargetSelection = false;
            this.chooseNextVein();
            return;
        }

        if (this.currentTarget && FeatureCache.isFeatureLockedByOther(this.currentTarget, this.context.entity.id)) {
            this.onFeatureLockedByOther();
        }

        if (system.currentTick - this.lastSwapCheckTick < GoLoggingProcedureData.SwapCheckInterval) return;
        this.lastSwapCheckTick = system.currentTick;

        if (this.currentSubstate?.is(PathToRandomPointProcedure)) {
            this.tryExitRandomSearch();
            return;
        }

        const isInGoMineVein = this.currentSubstate?.is(GoMineVeinProcedure);
        const isInPathToNode = this.currentSubstate?.currentSubstate?.is(PathToNodeProcedure);
        if (isInGoMineVein && isInPathToNode) this.trySwapToNearerTree();
    }

    tryCleanUpPillarBlocks() {
        const mineBlocksProcedure = this.getSubstate(MineBlocksProcedure);
        mineBlocksProcedure.setBlocks(this.getPillarBlocksToMine());
        // Do not place more blocks while cleaning up pillar blocks.
        mineBlocksProcedure.setCanPlaceBlocks(false);
        this.context.getValue(PillarBlockLocationsVar).length = 0;
        this.setSubstate(mineBlocksProcedure);
    }

    onFeatureLockedByOther() {
        this.setCurrentTarget(null);
        this.setSubstate(null);
        this.pendingTargetSelection = true;
    }

    getLookedAtTree() {
        let hit = null;
        try {
            hit = this.context.actor?.getBlockFromViewDirection?.({
                maxDistance: 8,
                includeLiquidBlocks: false,
                includePassableBlocks: false,
            }) ?? null;
        } catch { /* raycast can fail while a chunk is unloading */ }

        const hitBlock = hit?.block ?? null;
        if (!hitBlock?.isValid) return null;

        const dimension = hitBlock.dimension ?? overworld;
        const candidates = [];
        if (FeatureCacheData.TreeBlockTypes.includes(hitBlock.typeId)) {
            candidates.push(hitBlock);
        } else if (FeatureCacheData.TreeLeafTypes.includes(hitBlock.typeId)) {
            // If the crosshair lands on leaves, check directly below and the
            // adjacent trunk columns. This is bounded and only runs on selection.
            const origin = hitBlock.location;
            const offsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
            for (const [dx, dz] of offsets) {
                for (let dy = 0; dy <= 7; dy++) {
                    try {
                        const block = dimension.getBlock({ x: origin.x + dx, y: origin.y - dy, z: origin.z + dz });
                        if (block && FeatureCacheData.TreeBlockTypes.includes(block.typeId)) candidates.push(block);
                    } catch { /* unloaded candidate */ }
                }
            }
        }

        for (const block of candidates) {
            const location = V3.fromBlock(block, dimension);
            const feature = FeatureCache.getFeatureAtLocation(location)
                ?? FeatureCache.getLazyFeatureAtLocation(location);
            if (!feature || !FeatureCache.isFeatureValid(feature)) continue;
            if (FeatureCache.isFeatureLockedByOther(feature, this.context.entity.id)) continue;
            if (!this.isWithinMaxDistanceFromPlayer(feature)) continue;
            return feature;
        }
        return null;
    }

    hasLoggingTool() {
        try {
            const inv = this.context.entity.getMobComponent?.("VirtualInventoryComponent");
            if (!inv) return true;
            const axes = ["minecraft:wooden_axe", "minecraft:stone_axe", "minecraft:iron_axe", "minecraft:golden_axe", "minecraft:diamond_axe", "minecraft:netherite_axe"];
            return axes.some((id) => inv.hasItemType?.(id));
        } catch { return true; }
    }

    chooseNextVein() {
        const lookedAt = this.getLookedAtTree();
        if (lookedAt) {
            this.setVein(lookedAt);
            this.lastSwapCheckTick = system.currentTick;
            return;
        }

        const nearest = this.context.getValue(NearestTreeFeatureVar.identifier)?.feature ?? null;
        if (nearest && FeatureCache.isFeatureValid(nearest)) {
            this.setVein(nearest);
            this.lastSwapCheckTick = system.currentTick;
            return;
        }

        if (this.canRandomSearch) return this.enterRandomSearch();
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }

    enterRandomSearch() {
        const pathToRandomPoint = this.getSubstate(PathToRandomPointProcedure);
        pathToRandomPoint.setSearchVolume(GoLoggingProcedureData.RandomSearchVolume);
        pathToRandomPoint.setOffsetInViewDirection(GoLoggingProcedureData.RandomOffsetInViewDirection);
        pathToRandomPoint.setOnSurfaceOnly(true);
        this.setSubstate(pathToRandomPoint);
        this.broadcastSignal("onSearch");
    }

    tryExitRandomSearch() {
        const nearest = this.context.getValue(NearestTreeFeatureVar.identifier)?.feature ?? null;
        if (!nearest || !FeatureCache.isFeatureValid(nearest)) return;
        if (!this.isWithinMaxDistanceFromPlayer(nearest)) return;
        this.setVein(nearest);
        this.lastSwapCheckTick = system.currentTick;
    }

    isWithinMaxDistanceFromPlayer(feature) {
        if (this.maxFeatureDistanceFromPlayer === null) return true;
        const nearestPlayer = this.context.getValue(NearestPlayerVar);
        if (!nearestPlayer) return true;
        const playerLocation = V3.fromEntity(nearestPlayer.entity, overworld);
        return playerLocation.distance(feature.root) <= this.maxFeatureDistanceFromPlayer;
    }

    trySwapToNearerTree() {
        if (!this.currentTarget) return;
        const nearest = this.context.getValue(NearestTreeFeatureVar.identifier)?.feature ?? null;
        if (!nearest || nearest === this.currentTarget || !FeatureCache.isFeatureValid(nearest)) return;
        const entityRoot = this.context.getValue(LocationVar);
        const currentDistance = entityRoot.distance(this.currentTarget.root);
        const nearestDistance = entityRoot.distance(nearest.root);
        if (nearestDistance >= currentDistance) return;
        this.setVein(nearest);
    }

    setVein(feature) {
        if (!feature || !FeatureCache.isFeatureValid(feature)) {
            this.setCurrentTarget(null);
            return this.broadcastSignal("onFailure");
        }
        if (!this.isWithinMaxDistanceFromPlayer(feature)) {
            this.setCurrentTarget(null);
            return this.broadcastSignal("onFailure");
        }

        this.setCurrentTarget(feature);
        const goMineVeinProcedure = this.getSubstate(GoMineVeinProcedure);
        goMineVeinProcedure.setTargetVein(feature);
        this.setSubstate(goMineVeinProcedure);
    }

    getPillarBlocksToMine() {
        const locations = this.context.getValue(PillarBlockLocationsVar) ?? [];
        const blocks = [];
        for (const location of locations) {
            let block = BlockUtils.fromV3(location);
            if (!block) continue;
            block = createCachedProxy(block, new Map(Object.entries({ location })));
            blocks.push(block);
        }
        return blocks;
    }

    constructor(...args) {
        super(...args);
        this.currentTarget = null;
        this.lastSwapCheckTick = 0;
        this.maxFeatureDistanceFromPlayer = null;
        this.canRandomSearch = true;
        this.pendingTargetSelection = false;
    }
}

GoLoggingProcedure.definition = {
    identifier: "procedure:go_logging",
    priority: GoLoggingProcedureData.Priority,
    registry,
    initialState: null
};
