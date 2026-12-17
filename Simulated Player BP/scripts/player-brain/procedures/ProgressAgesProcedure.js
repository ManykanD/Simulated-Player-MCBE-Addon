import { ItemStack, system } from "@minecraft/server";
import AgesData from "../../data/AgesData.js";
import ProgressAgesProcedureData from "../../data/player-brain/Procedures/ProgressAgesProcedureData.js";
import GoMiningProcedureData from "../../data/player-brain/Procedures/GoMiningProcedureData.js";
import { InventoryData } from "../../data/InventoryData.js";
import BedHelper from "../../helpers/BedHelper.js";
import CraftingHelper from "../../helpers/CraftingHelper.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";

import { Procedure } from "../Procedure.js";
import { CraftItemsProcedure } from "./CraftItemsProcedure.js";
import { GoHomeProcedure } from "./GoHomeProcedure.js";
import { GoLoggingProcedure } from "./GoLoggingProcedure.js";
import { GoMiningProcedure } from "./GoMiningProcedure.js";
import { GoUseChestsProcedure } from "./GoUseChestsProcedure.js";
import { UseTablesProcedure } from "./UseTablesProcedure.js";
import { EntityStore } from "../../store/EntityStore.js";
/** The cheapest bed the bot can make for itself. */
const HOME_BED_ID = "minecraft:straw_bed";
/** Distance searched for a bed before crafting one. */
const HOME_SEARCH_RADIUS = 16;
const BASE_FAILURE_RETRY_TICKS = 20;
const MAX_FAILURE_RETRY_TICKS = 100;

const registry = [
    GoLoggingProcedure,
    GoMiningProcedure,
    UseTablesProcedure,
    GoHomeProcedure
];
export class ProgressAgesProcedure extends Procedure {
    get useTablesProcedure() {
        return this.getSubstate(UseTablesProcedure);
    }
    get craftItemsProcedure() {
        return this.useTablesProcedure.getSubstate(CraftItemsProcedure);
    }
    setCanGoHome(canGoHome) {
        this.canGoHome = canGoHome;
    }
    setCanSmelt(canSmelt) {
        this.canSmelt = canSmelt;
    }
    setCanRandomSearch(canSearch) {
        this.canRandomSearch = canSearch;
    }
    setMaxFeatureDistanceFromPlayer(distance) {
        this.maxFeatureDistanceFromPlayer = distance;
    }
    setHomeOrTablesInterval(interval) {
        this.homeOrTablesInterval = interval ?? ProgressAgesProcedureData.DefaultGoHomeOrTablesInterval;
    }
    onEnter(memory) {
        this.pendingRecovery = null;
        this.recoveryFailures = 0;
        if (memory) this.restoreMemory(memory);
        this.currentAge = EntityStore.get(this.context.entity, "currentAge");
        this.previousAge = EntityStore.get(this.context.entity, "previousAge");
        this.lastInventoryCheckTick = system.currentTick;
        if (this.currentFeatureType !== null) {
            this.setSubstateForFeatureType(this.currentFeatureType);
            return;
        }
        this.tryAdvanceToNextAge();
        this.tryGoHomeOrUseTables();
    }
    setCurrentAge(age) {
        this.previousAge = this.currentAge;
        EntityStore.set(this.context.entity, "previousAge", this.previousAge);
        this.currentAge = age;
        EntityStore.set(this.context.entity, "currentAge", age);
        this.craftItemsProcedure.clearQueue();
        this.queueMissingItemsForCurrentAge();
        this.forceGoHomeOrTables = true;
    }
    restoreMemory(memory) {
        if (memory.currentFeatureType !== undefined) {
            this.currentFeatureType = memory.currentFeatureType;
        }
        if (memory.lastHomeOrTablesCheckTick !== undefined) {
            this.lastHomeOrTablesCheckTick = memory.lastHomeOrTablesCheckTick;
        }
        if (memory.currentEvergreenTarget !== undefined) {
            this.currentEvergreenTarget = memory.currentEvergreenTarget;
        }
        if (memory.forceGoHomeOrTables !== undefined) {
            this.forceGoHomeOrTables = memory.forceGoHomeOrTables;
        }
    }
    createMemory() {
        return {
            currentFeatureType: this.currentFeatureType,
            lastHomeOrTablesCheckTick: this.lastHomeOrTablesCheckTick,
            currentEvergreenTarget: this.currentEvergreenTarget,
            forceGoHomeOrTables: this.forceGoHomeOrTables
        };
    }
    onActiveTick() {
        // Never replace a failed child from inside its own onFailure signal stack.
        // Wait a few ticks, then enter the recovery state from the normal parent tick.
        if (this.pendingRecovery) {
            if (system.currentTick < this.pendingRecovery.dueTick) return;
            const recovery = this.pendingRecovery;
            this.pendingRecovery = null;
            if (recovery.useTables) this.tryUseTables();
            else this.setSubstateForFeatureType(recovery.featureType);
            return;
        }
        if (system.currentTick - this.lastInventoryCheckTick < ProgressAgesProcedureData.InventoryCheckInterval) return;
        this.lastInventoryCheckTick = system.currentTick;
        const hasChangedCraftingQueue = this.removeQueuedItemsAlreadyOwned();
        if (hasChangedCraftingQueue) {
            if (this.tryAdvanceToNextAge()) {
                this.craftItemsProcedure.clearQueue();
                this.tryGoHomeOrUseTables();
                return;
            }
        }
        if (this.downgradeAgeIfNecessary()) {
            this.craftItemsProcedure.clearQueue();
            this.tryGoHomeOrUseTables();
        } else {
            this.queuePickaxeIfMissing();
        }
    }
    removeQueuedItemsAlreadyOwned() {
        if (this.isInEvergreenAge()) return false;
        let hasRemovedItems = false;
        const craftItemsProcedure = this.craftItemsProcedure;
        const activeItemId = craftItemsProcedure.isActive ? craftItemsProcedure.itemQueue[0]?.id : null;
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const bestGear = InventoryHelper.getBestGearInInventory(this.context.entity);
        for (const craft of [
            ...craftItemsProcedure.itemQueue
        ]){
            const id = craft.id;
            if (id === activeItemId) continue;
            if (this.hasBetterGear(id, bestGear)) {
                craftItemsProcedure.removeItemFromQueue(id, 1);
                hasRemovedItems = true;
                continue;
            }
            const count = virtualInventory.countItemType(id);
            const queueCount = craft.remainingCrafts * (CraftingHelper.getRecipeForResult(id)?.result?.amount ?? 1);
            if (count < queueCount) continue;
            craftItemsProcedure.removeItemFromQueue(id, count);
            hasRemovedItems = true;
        }
        return hasRemovedItems;
    }
    onSubstateComplete(state) {
        this.recoveryFailures = 0;
        if (state.is(GoHomeProcedure)) {
            this.tryUseTables();
            return;
        }
        const timeSinceHomeOrTables = system.currentTick - this.lastHomeOrTablesCheckTick;
        const isNotAtHomeOrTables = state.is(GoLoggingProcedure) || state.is(GoMiningProcedure);
        if (isNotAtHomeOrTables && (timeSinceHomeOrTables >= this.homeOrTablesInterval || this.forceGoHomeOrTables)) {
            this.forceGoHomeOrTables = false;
            return this.tryGoHomeOrUseTables();
        }
        if (state.is(GoLoggingProcedure)) {
            // Reenter logging if not enough time has passed
            const loggingSubstate = this.getSubstate(GoLoggingProcedure);
            loggingSubstate.setCanRandomSearch(this.canRandomSearch);
            this.setSubstate(loggingSubstate);
        } else if (state.is(GoMiningProcedure)) {
            // Reenter mining if not enough time has passed
            const miningSubstate = this.getSubstate(GoMiningProcedure);
            miningSubstate.setPrimaryFeatureType(this.currentFeatureType);
            miningSubstate.setCanRandomSearch(this.canRandomSearch);
            miningSubstate.setMaxFeatureDistanceFromPlayer(this.maxFeatureDistanceFromPlayer);
            this.setSubstate(miningSubstate);
        } else if (state.is(UseTablesProcedure)) {
            // After using tables, see if it can advance to the next age
            this.tryAdvanceToNextAge();
            //Try crafting again
            this.tryUseTables();
        }
    }
    tryAdvanceToNextAge() {
        if (this.isInEvergreenAge() && this.craftItemsProcedure.itemQueue.length === 0) {
            this.currentEvergreenTarget = null;
            return true;
        }
        const currentAgeIndex = AgesData.AgePriorities.indexOf(this.currentAge);
        if (!this.hasCompletedAgeRequirements(this.currentAge)) return false;
        if (this.isPreviousAgeHigherThanCurrent()) {
            this.setCurrentAge(this.previousAge);
            return true;
        }
        if (currentAgeIndex < AgesData.AgePriorities.length - 1) {
            this.setCurrentAge(AgesData.AgePriorities[currentAgeIndex + 1]);
            return true;
        }
        return false;
    }
    isPreviousAgeHigherThanCurrent() {
        if (this.previousAge === null) return false;
        const currentAgeIndex = AgesData.AgePriorities.indexOf(this.currentAge);
        const previousAgeIndex = AgesData.AgePriorities.indexOf(this.previousAge);
        return previousAgeIndex > currentAgeIndex;
    }
    hasCompletedAgeRequirements(age) {
        if (this.isInEvergreenAge()) return false;
        const currentAgeRequirements = this.getAgeRequirements(age);
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const hasAllItems = currentAgeRequirements.every((item)=>virtualInventory.countItemType(item.id) >= item.amount);
        if (hasAllItems) return true;
        //If it doesn't have the exact items, but has better items, consider it complete
        const bestGear = InventoryHelper.getBestGearInInventory(this.context.entity);
        for (const item of currentAgeRequirements){
            if (!this.hasBetterGear(item.id, bestGear)) return false;
        }
        return true;
    }
    downgradeAgeIfNecessary() {
        //Prevent downgrading while dumping old gear in chests
        if (this.hasActiveSubstateOfType(GoUseChestsProcedure)) return false;
        const currentAgeIndex = AgesData.AgePriorities.indexOf(this.currentAge);
        if (this.shouldForceTorchAge(currentAgeIndex)) {
            this.setCurrentAge("torch");
            return true;
        }
        return this.downgradeToHighestUnfulfilledAge(currentAgeIndex);
    }
    shouldForceTorchAge(currentAgeIndex) {
        const torchAgeIndex = AgesData.AgePriorities.indexOf("torch");
        if (currentAgeIndex <= torchAgeIndex) return false;
        return !this.hasAnyAgeItem("torch");
    }
    downgradeToHighestUnfulfilledAge(currentAgeIndex) {
        let highestAgeWithItems = -1;
        for(let i = AgesData.AgePriorities.length - 1; i >= 0; i--){
            const age = AgesData.AgePriorities[i];
            const hasAnyItem = this.hasAnyAgeItem(age);
            if (hasAnyItem) {
                highestAgeWithItems = i;
                break;
            }
        }
        const targetAgeIndex = Math.min(currentAgeIndex, highestAgeWithItems + 1);
        if (targetAgeIndex === currentAgeIndex) return false;
        this.setCurrentAge(AgesData.AgePriorities[targetAgeIndex]);
        return true;
    }
    hasAnyAgeItem(age) {
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const currentAgeRequirements = this.getAgeRequirements(age);
        return currentAgeRequirements.some((item)=>virtualInventory.hasItemType(item.id));
    }
    queuePickaxeIfMissing() {
        if (!this.currentFeatureType) return;
        const hasPickaxe = InventoryHelper.hasPickaxeForFeature(this.context.entity, this.currentFeatureType);
        if (hasPickaxe) return;
        const requiredPickaxe = InventoryData.FeatureTypeToRequiredPickaxe[this.currentFeatureType];
        if (!requiredPickaxe) return;
        if (this.craftItemsProcedure.hasItemInQueue(requiredPickaxe)) return;
        this.craftItemsProcedure.prependItemToQueue(requiredPickaxe);
        const useTables = this.getSubstate(UseTablesProcedure);
        useTables.setCanSmelt(this.canSmelt);
        this.setSubstate(useTables);
    }
    tryGoHomeOrUseTables() {
        this.currentFeatureType = null;
        this.lastHomeOrTablesCheckTick = system.currentTick;
        if (this.canGoHome && this.context.getValue) {
            this.tryGoHome();
            return;
        }
        this.tryUseTables();
    }
    tryGoHome() {
        this.setSubstate(this.getSubstate(GoHomeProcedure));
    }
    tryUseTables() {
        this.queueMissingItemsForCurrentAge();
        if (this.craftItemsProcedure.itemQueue.length === 0) {
            return this.setSubstateForFeatureType(this.currentAge === "wood" || !this.currentAge ? "tree" : "stone");
        }
        const useTables = this.getSubstate(UseTablesProcedure);
        useTables.setCanSmelt(this.canSmelt);
        this.setSubstate(useTables);
    }
    /** A bed is home, so the bot makes one when it has hay and no bed to use. */
    queueHomeBed(virtualInventory) {
        if (this.craftItemsProcedure.hasItemInQueue(HOME_BED_ID)) return;
        if ((virtualInventory?.countItemType(HOME_BED_ID) ?? 0) > 0) return;
        if (BedHelper.findNearestBed(this.context.entity, HOME_SEARCH_RADIUS)) return;
        if ((virtualInventory?.countItemType("minecraft:hay_block") ?? 0) < 3) return;
        this.craftItemsProcedure.addItemToQueue(HOME_BED_ID, 1);
    }
    queueMissingItemsForCurrentAge() {
        const isEvergreen = this.isInEvergreenAge();
        const currentAgeRequirements = this.getAgeRequirements(this.currentAge);
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const bestGear = InventoryHelper.getBestGearInInventory(this.context.entity);
        for (const item of currentAgeRequirements){
            const currentCount = virtualInventory.countItemType(item.id);
            if (this.craftItemsProcedure.hasItemInQueue(item.id)) continue;
            if (!isEvergreen && currentCount >= item.amount) continue;
            if (!isEvergreen && this.hasBetterGear(item.id, bestGear)) continue;
            const queueAmount = isEvergreen ? item.amount : item.amount - currentCount;
            this.craftItemsProcedure.addItemToQueue(item.id, queueAmount);
        }
        this.queueHomeBed(virtualInventory);
    }
    hasBetterGear(itemId, bestGear) {
        if (!InventoryHelper.isGear(itemId)) return false;
        const itemStack = new ItemStack(itemId, 1);
        return InventoryHelper.isBetterGear(itemStack, bestGear) === false;
    }
    getAgeRequirements(age) {
        if (age !== "evergreen") return AgesData.AgeRequirementsMap[age] ?? [];
        if (this.currentEvergreenTarget) return [
            this.currentEvergreenTarget
        ];
        const randomIndex = Math.floor(Math.random() * AgesData.EvergreenAgeOptions.length);
        this.currentEvergreenTarget = AgesData.EvergreenAgeOptions[randomIndex];
        return [
            AgesData.EvergreenAgeOptions[randomIndex]
        ];
    }
    isInEvergreenAge() {
        return this.currentAge === "evergreen";
    }
    scheduleFailureRecovery({ useTables = false, featureType = null } = {}) {
        if (this.pendingRecovery) return;
        this.recoveryFailures = Math.min((this.recoveryFailures ?? 0) + 1, 5);
        const delay = Math.min(BASE_FAILURE_RETRY_TICKS * this.recoveryFailures, MAX_FAILURE_RETRY_TICKS);
        this.pendingRecovery = {
            useTables,
            featureType: featureType ?? (this.currentAge === "wood" || !this.currentAge ? "tree" : "stone"),
            dueTick: system.currentTick + delay,
        };
        this.lastInventoryCheckTick = system.currentTick;
    }
    onSubstateFailure(state) {
        let useTables = false;
        let featureType = null;
        if (state.is(GoHomeProcedure)) {
            useTables = true;
        } else if (state.is(UseTablesProcedure)) {
            const missingIngredient = state.missingIngredient;
            if (missingIngredient?.id) {
                featureType = ProgressAgesProcedureData.IngredientToFeatureType[missingIngredient.id] ?? null;
            }
        }

        // The failing child must be exited before its parent retries. This also
        // releases a stale mining target/lock and prevents the child from ticking
        // again while the delayed recovery is pending.
        this.setSubstate(null);
        this.currentFeatureType = featureType;
        this.scheduleFailureRecovery({ useTables, featureType });
    }
    setSubstateForFeatureType(featureType) {
        const fallbackFeatureType = this.currentAge === "wood" || !this.currentAge ? "tree" : "stone";
        const validFeatureType = featureType === "tree" || Object.prototype.hasOwnProperty.call(GoMiningProcedureData.NearestVars, featureType);
        featureType = validFeatureType ? featureType : fallbackFeatureType;
        this.currentFeatureType = featureType;
        if (featureType === "tree") {
            const loggingSubstate = this.getSubstate(GoLoggingProcedure);
            loggingSubstate.setCanRandomSearch(this.canRandomSearch);
            loggingSubstate.setMaxFeatureDistanceFromPlayer(this.maxFeatureDistanceFromPlayer);
            this.setSubstate(loggingSubstate);
        } else {
            const miningSubstate = this.getSubstate(GoMiningProcedure);
            miningSubstate.setPrimaryFeatureType(featureType);
            miningSubstate.setCanRandomSearch(this.canRandomSearch);
            miningSubstate.setMaxFeatureDistanceFromPlayer(this.maxFeatureDistanceFromPlayer);
            this.setSubstate(miningSubstate);
        }
    }
    constructor(...args){
        super(...args);
        this.currentAge = "wood";
        this.previousAge = null;
        this.currentFeatureType = null;
        this.lastInventoryCheckTick = 0;
        this.lastHomeOrTablesCheckTick = 0;
        this.canGoHome = true;
        this.canSmelt = true;
        this.canRandomSearch = true;
        this.maxFeatureDistanceFromPlayer = null;
        this.homeOrTablesInterval = ProgressAgesProcedureData.DefaultGoHomeOrTablesInterval;
        this.forceGoHomeOrTables = false;
        this.currentEvergreenTarget = null;
        this.pendingRecovery = null;
        this.recoveryFailures = 0;
    }
    onExit() {
        this.pendingRecovery = null;
    }
}
ProgressAgesProcedure.definition = {
    identifier: "procedure:progress_ages",
    priority: ProgressAgesProcedureData.Priority,
    registry,
    initialState: null
};

