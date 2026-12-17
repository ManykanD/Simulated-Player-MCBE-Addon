import { system } from "@minecraft/server";
import { LocationVar } from "../Context/LocationVar.js";
import { NearestPlayerVar } from "../Context/NearestPlayerVar.js";
import GoMiningProcedureData from "../../data/player-brain/Procedures/GoMiningProcedureData.js";
import FeatureCache from "../../feature-cache/FeatureCache.js";
import V3 from "../../helpers/vectors/V3.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import { Procedure } from "../Procedure.js";
import { GoMineVeinProcedure } from "./GoMineVeinProcedure.js";
import { MineBlockProcedure } from "./MineBlockProcedure.js";
import { PathToRandomPointProcedure } from "./PathToRandomPointProcedure.js";
const registry = [
    GoMineVeinProcedure,
    PathToRandomPointProcedure
];
export class GoMiningProcedure extends Procedure {
    get currentTargetIsPrimary() {
        return this.currentTarget?.type === this.primaryFeatureType;
    }
    setMaxFeatureDistanceFromPlayer(distance) {
        this.maxFeatureDistanceFromPlayer = distance;
    }
    setCanRandomSearch(canSearch) {
        this.canRandomSearch = canSearch;
    }
    setPrimaryFeatureType(featureType) {
        this.primaryFeatureType = featureType;
        this.primaryNearestVar = GoMiningProcedureData.NearestVars[featureType];
        this.primaryReachableVar = GoMiningProcedureData.ReachableVars[featureType];
        const secondaryTypes = this.getSecondaryTypes();
        this.secondaryReachableVars = secondaryTypes.map((t)=>GoMiningProcedureData.ReachableVars[t]);
    // chooseNextVein is deferred to onActiveTick to avoid deep synchronous call stacks
    }
    getSecondaryTypes() {
        const secondaryTypes = GoMiningProcedureData.SecondaryVeins[this.primaryFeatureType] ?? [];
        return secondaryTypes.filter((secondaryType)=>InventoryHelper.hasPickaxeForFeature(this.context.entity, secondaryType));
    }
    getCurrentFeatureTypes() {
        if (!this.primaryFeatureType) return [];
        return [
            this.primaryFeatureType,
            ...this.getSecondaryTypes()
        ];
    }
    onEnter(memory) {
                this.tryRestoreFromMemory(memory);
    // chooseNextVein is deferred to onActiveTick to avoid deep synchronous call stacks
    }
    tryRestoreFromMemory(memory) {
        if (!memory?.targetId) return false;
        const feature = FeatureCache.getFeatureById(memory.targetId);
        if (!feature) return false;
        if (!FeatureCache.isFeatureValid(feature)) return false;
        if (FeatureCache.isFeatureLockedByOther(feature, this.context.entity.id)) return false;
        if (!this.isWithinMaxDistanceFromPlayer(feature)) return false;
        // A persisted target can be stale after a reload or a range change.
        // Ignore it quietly during enter; the next active tick chooses a fresh vein.
        return this.setVein(feature, true);
    }
    createMemory() {
        // Persist an explicit null when a target is cleared. Returning undefined
        // left the previous target id in the entity store and could restore the
        // same failed feature every time ProgressAges restarted mining.
        return { targetId: this.currentTarget?.id ?? null };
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
    onSubstateComplete(_state) {
        const completedTargetWasPrimary = this.currentTargetIsPrimary;
        this.setCurrentTarget(null);
        if (completedTargetWasPrimary) {
            this.broadcastSignal("onComplete");
        } else {
            // Do not enter another vein from inside the completed child's
            // signal stack. The next active tick performs target selection.
            this.pendingTargetSelection = true;
        }
    }
    onSubstateFailure() {
        this.setCurrentTarget(null);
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
        if (this.isMiningVein()) return;
        if (system.currentTick - this.lastSwapCheckTick < GoMiningProcedureData.SwapCheckInterval) return;
        this.lastSwapCheckTick = system.currentTick;
        if (this.currentSubstate?.is(PathToRandomPointProcedure)) this.tryExitRandomSearch();
        else { this.trySwapToNearestReachable(); }
    }
    onFeatureLockedByOther() {
        this.setCurrentTarget(null);
        this.setSubstate(null);
        this.pendingTargetSelection = true;
    }
    chooseNextVein() {
        const next = this.getNearestReachable() ?? this.getNearestPrimaryFeature();
        if (next) {
            if (this.setVein(next)) this.lastSwapCheckTick = system.currentTick;
            return;
        }
        if (this.canRandomSearch) return this.enterRandomSearch();
        this.setSubstate(null);
        return this.broadcastSignal("onFailure");
    }
    isWithinMaxDistanceFromPlayer(feature) {
        if (!feature || feature.isRemoved || !feature.root) return false;
        if (this.maxFeatureDistanceFromPlayer === null) return true;
        const nearestPlayer = this.context.getValue(NearestPlayerVar);
        if (!nearestPlayer) return true;
        const playerLocation = V3.fromEntity(nearestPlayer.entity, overworld);
        const featureRoot = feature.root;
        return playerLocation.distance(featureRoot) <= this.maxFeatureDistanceFromPlayer;
    }

    enterRandomSearch() {
        // Match AI Players: this volume is below the bot, so do not force
        // the random point selector to snap to the surface of the terrain.
        const pathToRandomPoint = this.getSubstate(PathToRandomPointProcedure);
        pathToRandomPoint.setSearchVolume(GoMiningProcedureData.RandomSearchVolume);
        pathToRandomPoint.setOffsetInViewDirection(GoMiningProcedureData.RandomOffsetInViewDirection);
        pathToRandomPoint.setOnSurfaceOnly(false);
        this.setSubstate(pathToRandomPoint);
        this.broadcastSignal("onSearch");
    }
    tryExitRandomSearch() {
        const next = this.getNearestReachable() ?? this.getNearestPrimaryFeature();
        if (!next) return;
        this.setVein(next);
        this.lastSwapCheckTick = system.currentTick;
    }
    trySwapToNearestReachable() {
        if (!this.currentTarget) return;
        const nearest = this.getNearestReachable();
        if (!nearest || nearest === this.currentTarget) return;
        this.setVein(nearest);
    }
    setVein(feature, silent = false) {
        if (!feature || feature.isRemoved || !this.isWithinMaxDistanceFromPlayer(feature)) {
            this.setCurrentTarget(null);
            this.setSubstate(null);
            if (!silent) this.broadcastSignal("onFailure");
            return false;
        }
        this.setCurrentTarget(feature);
        const goMineVeinProcedure = this.getSubstate(GoMineVeinProcedure);
        goMineVeinProcedure.setTargetVein(feature);
        this.setSubstate(goMineVeinProcedure);
        return true;
    }
    getReachableFeatures(varId) {
        if (!varId) return [];
        return this.context.getValue(varId)?.features ?? [];
    }
    getAllReachableFeatures() {
        const allVars = [
            this.primaryReachableVar,
            ...this.secondaryReachableVars
        ];
        return allVars.flatMap((varId)=>this.getReachableFeatures(varId));
    }
    getNearestReachable() {
        const entityRoot = this.context.getValue(LocationVar);
        let best = null;
        for (const feature of this.getAllReachableFeatures()){
            if (!this.isWithinMaxDistanceFromPlayer(feature)) continue;
            const distance = entityRoot.distance(feature.root);
            if (best && distance >= best.distance) continue;
            best = {
                object: feature,
                distance
            };
        }
        return best?.object ?? null;
    }
    getNearestPrimaryFeature() {
        if (!this.primaryNearestVar) return null;
        const feature = this.context.getValue(this.primaryNearestVar)?.feature ?? null;
        return feature && this.isWithinMaxDistanceFromPlayer(feature) ? feature : null;
    }
    isMiningVein() {
        const substate = this.currentSubstate;
        // The actual hierarchy is GoMineVein -> MineBlocks -> MineBlock.
        // The old direct-child check could never see MineBlockProcedure, so
        // GoMining kept reconsidering/switching targets during a vein operation.
        return Boolean(substate?.is(GoMineVeinProcedure)
            && substate.hasActiveSubstateOfType?.(MineBlockProcedure));
    }
    constructor(...args){
        super(...args);
        this.secondaryReachableVars = [];
        this.currentTarget = null;
        this.lastSwapCheckTick = 0;
        this.maxFeatureDistanceFromPlayer = null;
        this.canRandomSearch = true;
        this.pendingTargetSelection = false;
    }
}
GoMiningProcedure.definition = {
    identifier: "procedure:go_mining",
    priority: GoMiningProcedureData.Priority,
    registry,
    initialState: null
};
