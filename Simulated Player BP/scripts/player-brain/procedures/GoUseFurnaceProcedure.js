import { EntityStore } from "../../store/EntityStore.js";
/* eslint-disable max-lines */ import { BlockPermutation, ItemStack } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import { SmeltStep } from "../steps/SmeltStep.js";
import GoUseFurnaceProcedureData from "../../data/player-brain/procedures/GoUseFurnaceProcedureData.js";
import CraftingTreeData from "../../data/CraftingTreeData.js";
import V3 from "../../helpers/vectors/V3.js";
import RotationHelper from "../../helpers/RotationHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { GoBuildBlockProcedure } from "./GoBuildBlockProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
import { TryPickupItemsProcedure } from "./TryPickupItemsProcedure.js";
import { PlayerActions } from "../steps/PlayerActions.js";
const registry = [
    GoBuildBlockProcedure,
    PathToNodeProcedure,
    SmeltStep,
    SwapToItemProcedure,
    TryPickupItemsProcedure
];
export class GoUseFurnaceProcedure extends Procedure {
    setItemToSmelt(item) {
        if (this.isActive) return;
        this.itemToSmelt = item;
    }
    setFurnaceIntent(intent) {
        this.furnaceIntent = intent;
    }
    setShouldWaitForSmeltCompletion(shouldWait) {
        this.shouldWaitForSmeltCompletion = shouldWait;
    }
    setIsInHome(isInHome) {
        this.isInHome = isInHome;
    }
    onEnter(memory) {
                this.ownsFurnace = false;
        this.furnace = null;
        this.insertionPhase = null;
        this.insertionPhaseStartTick = 0;
        this.hasReachedFurnace = false;
        this.isInteractAnimationPlaying = false;
        this.interactAnimationStartTick = 0;
        this.failureReason = null;
        this.hasDroppedItem = false;
        if (memory) {
            this.restoreMemory(memory);
        }
        this.refreshFurnaceOwnership();
        if (!this.ownsFurnace) this.validateExistingOwnedFurnace();
        if (this.furnaceIntent === "smeltItems") {
            if (!this.itemToSmelt) {
                        this.broadcastSignal("onFailure");
                return;
            }
            const resultTypeId = CraftingTreeData.RawMaterialToSmeltedMaterialMap[this.itemToSmelt.typeId];
            if (!resultTypeId) {
                //Unknown ore type, cannot smelt
                        this.broadcastSignal("onFailure");
                return;
            }
            this.targetResult = new ItemStack(resultTypeId, this.itemToSmelt.amount);
        }
        this.ensureFurnace();
    }
    restoreMemory(memory) {
        if (!this.furnace && memory.furnaceLocation) {
            const location = V3.fromSerializedLocation(memory.furnaceLocation);
            this.furnace = BlockUtils.fromV3(location);
            if (this.furnace && this.furnace.type.id !== GoUseFurnaceProcedure.furnaceId && this.furnace.type.id !== GoUseFurnaceProcedure.litFurnaceId) {
                this.furnace = null;
            }
        }
        if (!this.itemToSmelt && memory.itemToSmelt) {
            this.itemToSmelt = new ItemStack(memory.itemToSmelt.typeId, memory.itemToSmelt.amount);
        }
    }
    createMemory() {
        return {
            itemToSmelt: this.itemToSmelt ? {
                typeId: this.itemToSmelt.typeId,
                amount: this.itemToSmelt.amount
            } : null,
            furnaceLocation: this.furnace ? V3.fromBlock(this.furnace).toJSON() : null
        };
    }
    refreshFurnaceOwnership() {
        if (!this.ownsFurnace) return;
        if (GoUseFurnaceProcedure.isFurnace(this.furnace)) return;
        this.ownsFurnace = false;
    }
    static isFurnace(block) {
        if (!block) return false;
        return block.type.id === GoUseFurnaceProcedure.furnaceId || block.type.id === GoUseFurnaceProcedure.litFurnaceId;
    }
    onExit(_exitType) {
        if (_exitType !== ExitType.Standard) return;
        /* SimulatedPlayer has no spui:is_using_item */
    }
    onActiveTick() {
        if (this.currentSubstate?.is(PathToNodeProcedure)) this.whilePathing();
        if (this.hasReachedFurnace) {
            if (!this.furnace?.isValid) { return this.broadcastSignal("onFailure"); }
            RotationHelper.lookAtBlock(this.context.entity, this.furnace);
        }
        if (this.insertionPhase !== null) this.tickInsertionPhase();
        if (this.isInteractAnimationPlaying && this.activeTicks - this.interactAnimationStartTick > GoUseFurnaceProcedureData.InteractAnimationDuration) {
            /* SimulatedPlayer has no spui:is_using_item */
            this.isInteractAnimationPlaying = false;
        }
    }
    playInteractAnimation() {
        // SimulatedPlayer has no is_using_item property, so play the native
        // player arm swing instead to show the bot is using the furnace.
        PlayerActions.playBlockPlacementAnimation(this.context);
        this.isInteractAnimationPlaying = true;
        this.interactAnimationStartTick = this.activeTicks;
    }
    setupSmelt() {
        if (!this.furnace) { return this.broadcastSignal("onFailure"); }
        this.setSubstate(null);
        this.hasReachedFurnace = true;
        this.playInteractAnimation();
        //Start with removing output so we confirm the smelt is necessary first
        this.beginInsertionPhase("removeOutput");
    }
    beginInsertionPhase(phase) {
        this.insertionPhase = phase;
        this.insertionPhaseStartTick = this.activeTicks;
    }
    getFurnaceContainer() {
        if (!this.furnace) return null;
        return this.furnace.getComponent("minecraft:inventory")?.container ?? null;
    }
    tickInsertionPhase() {
        const elapsed = this.activeTicks - this.insertionPhaseStartTick;
        const furnaceContainer = this.getFurnaceContainer();
        if (!furnaceContainer) {
            this.insertionPhase = null;
                    return this.broadcastSignal("onFailure");
        }
        switch(this.insertionPhase){
            case "removeOutput":
                {
                    if (elapsed < GoUseFurnaceProcedureData.RemoveOutputDelay) return;
                    this.insertionPhase = null;
                    if (this.checkIfOutputItemCompletesSmelt(furnaceContainer)) {
                        return this.completeSmelt();
                    }
                    if (this.furnaceIntent === "withdraw") return this.broadcastSignal("onComplete");
                    this.beginInsertionPhase("insertInput");
                    break;
                }
            case "insertInput":
                {
                    if (elapsed < GoUseFurnaceProcedureData.InsertInputDelay) return;
                    if (!this.tryInsertInputItem(furnaceContainer)) {
                        this.insertionPhase = null;
                                return this.broadcastSignal("onFailure");
                    }
                    this.beginInsertionPhase("insertFuel");
                    break;
                }
            case "insertFuel":
                {
                    if (elapsed < GoUseFurnaceProcedureData.InsertFuelDelay) return;
                    if (!this.tryInsertFuel(furnaceContainer, this.targetResult.amount)) {
                        this.insertionPhase = null;
                        this.failureReason = "noFuel";
                                return this.broadcastSignal("onFailure");
                    }
                    this.insertionPhase = null;
                    this.tryStartSmeltStep();
                    break;
                }
        }
    }
    tryStartSmeltStep() {
        if (!this.shouldWaitForSmeltCompletion) return this.broadcastSignal("onComplete");
        const smeltStep = this.getSubstate(SmeltStep);
        this.setSubstate(smeltStep);
    }
    tryInsertInputItem(furnaceContainer) {
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const currentInputItem = furnaceContainer.getItem(0);
        if (currentInputItem && currentInputItem.amount > 0 && currentInputItem.type.id !== this.itemToSmelt.type.id) {
            //Remove the current item first
            const canPickup = virtualInventory.hasSpaceForItemStack(currentInputItem);
            if (canPickup) {
                virtualInventory.withdrawFromContainerSlot(furnaceContainer, 0);
            } else {
                this.context.entity.dimension.spawnItem(currentInputItem, this.context.entity.location);
                furnaceContainer.setItem(0, undefined);
                this.hasDroppedItem = true;
            }
        }
        //Double check we still have the item in case it was removed from the AIP
        const available = virtualInventory.countItemType(this.itemToSmelt.type.id);
        if (available < this.itemToSmelt.amount) return false;
        virtualInventory.depositItemStackToContainerSlot(this.itemToSmelt, furnaceContainer, 0);
        return true;
    }
    tryInsertFuel(furnaceContainer, amountRemaining) {
        const isFuranceLit = this.furnace.type.id === GoUseFurnaceProcedure.litFurnaceId;
        //Don't need to insert any more fuel
        if (isFuranceLit) return true;
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const currentFuelItem = furnaceContainer.getItem(1);
        if (currentFuelItem && currentFuelItem.amount > 0) {
            //Furnace is not lit but has something in the fuel slot, remove the current item first
            const canPickup = virtualInventory.hasSpaceForItemStack(currentFuelItem);
            if (canPickup) {
                virtualInventory.withdrawFromContainerSlot(furnaceContainer, 1);
            } else {
                this.context.entity.dimension.spawnItem(currentFuelItem, this.context.entity.location);
                furnaceContainer.setItem(1, undefined);
                this.hasDroppedItem = true;
            }
        }
        const fuelToUse = this.getFuelToUse(amountRemaining);
        if (!fuelToUse) return false;
        virtualInventory.depositItemStackToContainerSlot(fuelToUse, furnaceContainer, 1);
        return true;
    }
    getFuelToUse(amountRemaining) {
        for (const [fuelTypeId, duration] of Object.entries(GoUseFurnaceProcedureData.FuelDurationMap)){
            const needed = Math.ceil(amountRemaining / duration);
            const available = VirtualInventoryComponent.get(this.context.entity).countItemType(fuelTypeId);
            if (available < needed) continue;
            return new ItemStack(fuelTypeId, needed);
        }
        return null;
    }
    checkIfOutputItemCompletesSmelt(furnaceContainer) {
        const currentOutputItem = furnaceContainer.getItem(2);
        if (!currentOutputItem || currentOutputItem.amount <= 0) return false;
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const canPickup = virtualInventory.hasSpaceForItemStack(currentOutputItem);
        if (canPickup) {
            virtualInventory.withdrawFromContainerSlot(furnaceContainer, 2);
        } else {
            this.context.entity.dimension.spawnItem(currentOutputItem, this.context.entity.location);
            furnaceContainer.setItem(2, undefined);
            this.hasDroppedItem = true;
        }
        if (this.furnaceIntent === "withdraw") {
            this.targetResult = currentOutputItem;
            return true;
        }
        if (currentOutputItem.type.id !== this.targetResult?.type.id) return false;
        const remainingAmount = this.targetResult.amount - currentOutputItem.amount;
        if (remainingAmount <= 0) {
            //The existing output item fulfilled the smelt goal, complete the routine
            return true;
        }
        this.targetResult.amount = remainingAmount;
        return false;
    }
    checkForSmeltingCompletion() {
        //Furnace has been broken
        if (!this.furnace) return "failure";
        const furnaceInventory = this.furnace.getComponent("minecraft:inventory");
        if (!furnaceInventory?.container) return "failure";
        this.playInteractAnimation();
        const inputSlot = furnaceInventory.container.getItem(0);
        //The input item type has been swapped by the player
        if (inputSlot && inputSlot.amount > 0 && inputSlot.type.id !== this.itemToSmelt?.type.id) return "failure";
        const result = furnaceInventory.container.getItem(2);
        if (result && result.type.id === this.targetResult?.type.id && result.amount >= this.targetResult.amount) {
            //Give result
            const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
            const canPickup = virtualInventory.hasSpaceForItemStack(result);
            if (canPickup) {
                virtualInventory.withdrawFromContainerSlot(furnaceInventory.container, 2);
            } else {
                this.context.entity.dimension.spawnItem(result, this.context.entity.location);
                furnaceInventory.container.setItem(2, undefined);
                this.hasDroppedItem = true;
            }
            return "success";
        }
        //Try to insert more fuel in case it has run out
        const amountRemaining = this.targetResult.amount - (result?.amount ?? 0);
        this.tryInsertFuel(furnaceInventory.container, amountRemaining);
        return "incomplete";
    }
    whilePathing() {
        if (this.activeTicks % GoUseFurnaceProcedureData.CanHighlightCheckDuration !== 0) return;
        if (BlockUtils.canHighlightBlock(this.context.entity, this.furnace)) this.onSubstateComplete(this.currentSubstate);
    }
    ensureFurnace() {
        if (this.furnace) {
            this.goToExistingFurnace(this.furnace);
            return;
        }
        const existingFurnace = this.getFurnaceInRange();
        if (existingFurnace) {
            this.goToExistingFurnace(existingFurnace);
            return;
        }
        this.tryBuildNewFurnace();
    }
    tryBuildNewFurnace() {
        const hasFurnaceInInventory = VirtualInventoryComponent.get(this.context.entity).hasItemType(GoUseFurnaceProcedure.furnaceId);
        if (!hasFurnaceInInventory) {
            this.failureReason = "noFurnace";
                    this.broadcastSignal("onFailure");
            return;
        }
        const goBuildBlockProcedure = this.getSubstate(GoBuildBlockProcedure);
        goBuildBlockProcedure.setPermutation(BlockPermutation.resolve(GoUseFurnaceProcedure.furnaceId));
        goBuildBlockProcedure.setRemoveFromInventory(true);
        goBuildBlockProcedure.setIsInHome(this.isInHome);
        this.setSubstate(goBuildBlockProcedure);
    }
    validateExistingOwnedFurnace() {
        const furnaceLocation = EntityStore.get(this.context.entity, "ownedFurnaceLocation");
        if (!furnaceLocation) return;
        const location = new V3(furnaceLocation).setDimension(overworld);
        const block = BlockUtils.fromV3(location);
        if (!GoUseFurnaceProcedure.isFurnace(block)) {
            // Furnace was removed externally – clear the key
            EntityStore.set(this.context.entity, "ownedFurnaceLocation", null);
            return;
        }
        this.furnace = block;
        this.ownsFurnace = true;
    }
    clearOwnedFurnace() {
        EntityStore.set(this.context.entity, "ownedFurnaceLocation", null);
        this.furnace = null;
        this.ownsFurnace = false;
    }
    setFurnaceAsOwned(furnaceLocation) {
        this.furnace = BlockUtils.fromV3(furnaceLocation);
        this.ownsFurnace = !!this.furnace;
        EntityStore.set(this.context.entity, "ownedFurnaceLocation", furnaceLocation.toJSON());
    }
    goToExistingFurnace(furnace) {
        if (this.ownsFurnace && this.furnace && !V3.fromBlock(this.furnace, overworld).sharesBlockWith(V3.fromBlock(furnace, overworld))) {
            this.ownsFurnace = false;
        }
        this.furnace = furnace;
        const canUseFurnaceNow = BlockUtils.canHighlightBlock(this.context.entity, furnace);
        if (canUseFurnaceNow) {
            this.setupSmelt();
        } else {
            const pathToNodeProcedure = this.getSubstate(PathToNodeProcedure);
            pathToNodeProcedure.setPrimaryLocation(V3.fromBlock(furnace, overworld));
            pathToNodeProcedure.setCanBreakBlocks(!this.isInHome);
            pathToNodeProcedure.setCanPlaceBlocks(true);
            this.setSubstate(pathToNodeProcedure);
        }
    }
    getFurnaceInRange() {
        const entityLocation = this.context.getValue(LocationVar).$.floor();
        const radius = GoUseFurnaceProcedureData.FurnaceSearchRadius;
        const filter = {
            includeTypes: [
                GoUseFurnaceProcedure.furnaceId,
                GoUseFurnaceProcedure.litFurnaceId
            ]
        };
        const blocks = BlockUtils.getBlocksInVolume(entityLocation, radius, filter);
        if (blocks.getCapacity() === 0) return null;
        const location = blocks.getBlockLocationIterator().next().value;
        if (!location) return null;
        return this.context.entity.dimension.getBlock(location) ?? null;
    }
    completeSmelt() {
        if (this.hasDroppedItem) {
            this.setSubstate(this.getSubstate(TryPickupItemsProcedure));
            return;
        }
        this.holdResultItem();
    }
    holdResultItem() {
        const swapToItem = this.getSubstate(SwapToItemProcedure);
        swapToItem.setItem(this.targetResult);
        swapToItem.setShouldScroll(false);
        swapToItem.setWarmupDuration(GoUseFurnaceProcedureData.DelayBeforeHoldingDuration);
        swapToItem.setHoldDuration(GoUseFurnaceProcedureData.HoldItemDuration);
        this.setSubstate(swapToItem);
    }
    handleAfterPathing() {
        //Make sure the furnace is still valid and not lit by another player
        if (!GoUseFurnaceProcedure.isFurnace(this.furnace)) {
            this.furnace = null;
            this.ensureFurnace();
            return;
        }
        this.setupSmelt();
    }
    onSubstateComplete(state) {
        if (state.is(GoBuildBlockProcedure)) {
            const furnaceLocation = this.getSubstate(GoBuildBlockProcedure).location;
            this.setFurnaceAsOwned(furnaceLocation);
            this.setupSmelt();
        } else if (state.is(PathToNodeProcedure)) {
            this.handleAfterPathing();
        } else if (state.is(SmeltStep)) {
            const smeltResult = this.checkForSmeltingCompletion();
            switch(smeltResult){
                case "success":
                    this.completeSmelt();
                    break;
                case "failure":
                            this.broadcastSignal("onFailure");
                    break;
                default:
                    this.tryStartSmeltStep();
                    break;
            }
        } else if (state.is(TryPickupItemsProcedure)) {
            this.holdResultItem();
        } else if (state.is(SwapToItemProcedure)) {
            this.broadcastSignal("onComplete");
        }
    }
    onSubstateFailure(state) {
                if (state.is(PathToNodeProcedure)) {
            //Give up and place a furnace instead
            this.tryBuildNewFurnace();
            return;
        }
                this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.furnace = null;
        this.ownsFurnace = false;
        this.itemToSmelt = null;
        this.targetResult = null;
        this.hasReachedFurnace = false;
        this.shouldWaitForSmeltCompletion = true;
        this.furnaceIntent = "smeltItems";
        this.hasDroppedItem = false;
        this.isInHome = false;
        this.isInteractAnimationPlaying = false;
        this.interactAnimationStartTick = 0;
        this.failureReason = null;
        this.insertionPhase = null;
        this.insertionPhaseStartTick = 0;
    }
}
GoUseFurnaceProcedure.definition = {
    identifier: "procedure:smelt_items",
    priority: GoUseFurnaceProcedureData.Priority,
    registry,
    initialState: null
};
GoUseFurnaceProcedure.furnaceId = "minecraft:furnace";
GoUseFurnaceProcedure.litFurnaceId = "minecraft:lit_furnace";

