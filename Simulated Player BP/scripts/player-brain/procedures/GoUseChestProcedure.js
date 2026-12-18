import { ItemStack, system } from "@minecraft/server";
import { NearestHomeVar } from "../context/NearestHomeVar.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
import { DepositItemStep } from "../steps/DepositItemStep.js";
import { WithdrawItemStep } from "../steps/WithdrawItemStep.js";
import SPBData from "../../data/SPBData.js";
import GoUseChestProcedureData from "../../data/player-brain/procedures/GoUseChestProcedureData.js";
import { InventoryData } from "../../data/InventoryData.js";
import CraftingHelper from "../../helpers/CraftingHelper.js";
import V3 from "../../helpers/vectors/V3.js";
import RotationHelper from "../../helpers/RotationHelper.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { InventoryUtil } from "../../utils/InventoryUtil.js";
const registry = [
    PathToNodeProcedure,
    DepositItemStep,
    WithdrawItemStep,
    SwapToItemProcedure
];
export class GoUseChestProcedure extends Procedure {
    setIntent(intent) {
        this.intent = intent;
    }
    setNeededIngredients(ingredients) {
        this.neededIngredients = ingredients;
    }
    setChest(chest) {
        this.chest = chest;
    }
    onEnter() {
                this.operations = [];
        this.phases = [];
        this.arrivalTick = null;
        if (!this.isValidChest()) { return this.broadcastSignal("onFailure"); }
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        pathToNode.setPrimaryLocation(V3.fromBlock(this.chest, overworld).grid());
        pathToNode.setWithinRadius(GoUseChestProcedureData.ChestPathRadius);
        pathToNode.setCanBreakBlocks(false);
        pathToNode.setCanPlaceBlocks(true);
        this.setSubstate(pathToNode);
    }
    onExit(exitType) {
        if (exitType === ExitType.Shutdown) return;
        try { this.chestOpener?.remove?.(); } catch { /* already removed */ }
        this.chestOpener = null;
    }
    onActiveTick() {
        if (this.arrivalTick === null) return;
        RotationHelper.lookAtBlock(this.context.entity, this.chest);
        if (system.currentTick - this.arrivalTick < GoUseChestProcedureData.TransferWarmupTicks) return;
        this.arrivalTick = null;
        this.startTransferringItems();
    }
    isValidChest() {
        return this.chest !== null && this.chest.typeId === "minecraft:chest";
    }
    startTransferringItems() {
        if (!this.isValidChest()) { return this.broadcastSignal("onFailure"); }
        this.queuePhasesFromIntent();
        this.tryExecuteNextOperation();
    }
    /** Hold the chest open with the same transient helper entity AI Players uses. */
    spawnChestOpener() {
        const chest = this.chest;
        if (!chest?.location) return;
        try {
            const location = {
                x: Math.floor(chest.location.x),
                y: Math.floor(chest.location.y) + 1,
                z: Math.floor(chest.location.z)
            };
            const dimension = chest.dimension ?? overworld;
            const entity = dimension.spawnEntity("simulated:chest_opener", location);
            this.chestOpener = {
                entity,
                remove: () => {
                    try { entity.remove(); } catch { /* already removed */ }
                }
            };
        } catch (error) {
            console.warn("[Brain] chest opener spawn failed: " + error);
        }
    }
    onSubstateComplete(state) {
        if (state.is(PathToNodeProcedure)) {
            this.spawnChestOpener();
            this.setSubstate(null);
            this.arrivalTick = system.currentTick;
            return;
        }
        if (state.is(DepositItemStep) || state.is(WithdrawItemStep)) {
            this.tryExecuteNextOperation();
        } else if (state.is(SwapToItemProcedure)) {
            this.broadcastSignal("onComplete");
        }
    }
    onSubstateFailure(state) {
                // If a deposit/withdraw fails, skip it and continue with the rest
        if (state.is(DepositItemStep) || state.is(WithdrawItemStep)) {
            return this.tryExecuteNextOperation();
        }
                this.broadcastSignal("onFailure");
    }
    swapToEmptyHand() {
        const swap = this.getSubstate(SwapToItemProcedure);
        swap.setItem(new ItemStack("minecraft:air"));
        swap.setShouldScroll(false);
        this.setSubstate(swap);
    }
    tryExecuteNextOperation() {
        if (!this.isValidChest()) { return this.broadcastSignal("onFailure"); }
        if (this.operations.length === 0) {
            const nextPhase = this.phases.shift();
            if (!nextPhase) return this.swapToEmptyHand();
            nextPhase();
            this.tryExecuteNextOperation();
            return;
        }
        const operation = this.operations.shift();
        if (operation.type === "withdraw") {
            const step = this.getSubstate(WithdrawItemStep);
            step.setChest(this.chest);
            step.setChestSlot(operation.slot);
            step.setAmount(operation.amount ?? null);
            this.setSubstate(step);
        } else {
            const step = this.getSubstate(DepositItemStep);
            step.setChest(this.chest);
            step.setEntitySlot(operation.slot);
            step.setAmount(operation.amount ?? null);
            this.setSubstate(step);
        }
    }
    queuePhasesFromIntent() {
        switch(this.intent){
            case "beforeCrafting":
                this.phases.push(()=>this.queueDepositInferiorGear());
                this.phases.push(()=>this.queueWithdrawBetterGear());
                this.phases.push(()=>this.queueWithdrawCraftingMaterials());
                this.phases.push(()=>this.queueWithdrawEssentialSupplies());
                this.phases.push(()=>this.queueWithdrawMinimumSupplies());
                this.phases.push(()=>this.tryQueueWithdrawTables());
                this.phases.push(()=>this.queueDepositInferiorGear());
                break;
            case "afterCrafting":
                this.phases.push(()=>this.queueDepositInferiorGear());
                this.phases.push(()=>this.queueDepositExtraItems());
                break;
        }
    }
    // #region Withdraw phases
    queueWithdrawBetterGear() {
        const entityBestGear = InventoryHelper.getBestGearInInventory(this.context.entity);
        const chestBestGear = InventoryHelper.getBestGearInInventory(this.chest);
        for (const data of chestBestGear.values()){
            if (InventoryHelper.isBetterGear(data.item, entityBestGear) !== true) continue;
            this.operations.push({
                type: "withdraw",
                slot: data.slot
            });
        }
    }
    queueWithdrawCraftingMaterials() {
        const chestContainer = InventoryUtil.getContainer(this.chest);
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        for (const ingredient of this.neededIngredients){
            const entityCount = virtualInventory.countItemType(ingredient.id);
            let remaining = ingredient.amount - entityCount;
            if (remaining <= 0) continue;
            const ingredientIds = CraftingHelper.TagResolutions[ingredient.id] ?? [
                ingredient.id
            ];
            for(let i = 0; i < chestContainer.size && remaining > 0; i++){
                const chestItem = chestContainer.getItem(i);
                if (!chestItem) continue;
                if (!ingredientIds.includes(chestItem.typeId)) continue;
                this.operations.push({
                    type: "withdraw",
                    slot: i
                });
                remaining -= chestItem.amount;
            }
        }
    }
    queueWithdrawEssentialSupplies() {
        const supplyIds = [
            "minecraft:torch",
            ...Object.keys(InventoryData.FoodPriority)
        ];
        this.queueWithdrawTypes(supplyIds, false);
    }
    queueWithdrawMinimumSupplies() {
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const itemDeficits = new Map();
        for(const supplyId in GoUseChestProcedureData.MinimumKeepAmounts){
            const minimum = GoUseChestProcedureData.MinimumKeepAmounts[supplyId];
            const entityCount = virtualInventory.countItemType(supplyId);
            const deficit = minimum - entityCount;
            if (deficit <= 0) continue;
            itemDeficits.set(supplyId, deficit);
        }
        this.queueWithdrawTypesByDeficit(itemDeficits);
        const familyDeficits = new Map();
        for(const family in GoUseChestProcedureData.MinimumKeepAmountsFamilies){
            const minimum = GoUseChestProcedureData.MinimumKeepAmountsFamilies[family];
            const entityCount = virtualInventory.countItemTypeOfFamily(family);
            const deficit = minimum - entityCount;
            if (deficit <= 0) continue;
            familyDeficits.set(family, deficit);
        }
        this.queueWithdrawFamiliesByDeficit(familyDeficits);
    }
    tryQueueWithdrawTables() {
        let types = [
            "minecraft:crafting_table",
            "minecraft:furnace"
        ];
        const home = this.context.getValue(NearestHomeVar);
        if (home) {
            const location = V3.fromEntity(home.entity, overworld);
            // Filter out blocks that exist within the home
            types = types.filter((t)=>{
                const hasBlock = BlockUtils.getBlocksInVolume(location, SPBData.InHomeRadius, {
                    includeTypes: [
                        t
                    ]
                }).getCapacity() > 0;
                return !hasBlock;
            });
        }
        this.queueWithdrawTypes(types, true);
    }
    queueWithdrawTypes(types, ignoreIfAlreadyHas) {
        const chestContainer = InventoryUtil.getContainer(this.chest);
        for(let i = 0; i < chestContainer.size; i++){
            const chestItem = chestContainer.getItem(i);
            if (!chestItem) continue;
            if (!types.includes(chestItem.typeId)) continue;
            if (ignoreIfAlreadyHas && VirtualInventoryComponent.get(this.context.entity).hasItemType(chestItem.typeId)) continue;
            this.operations.push({
                type: "withdraw",
                slot: i
            });
        }
    }
    queueWithdrawTypesByDeficit(deficits) {
        if (deficits.size === 0) return;
        const chestContainer = InventoryUtil.getContainer(this.chest);
        for(let i = 0; i < chestContainer.size; i++){
            const chestItem = chestContainer.getItem(i);
            if (!chestItem) continue;
            const remaining = deficits.get(chestItem.typeId);
            if (!remaining || remaining <= 0) continue;
            const amountToWithdraw = Math.min(remaining, chestItem.amount);
            this.operations.push({
                type: "withdraw",
                slot: i,
                amount: amountToWithdraw
            });
            deficits.set(chestItem.typeId, remaining - amountToWithdraw);
        }
    }
    queueWithdrawFamiliesByDeficit(deficits) {
        if (deficits.size === 0) return;
        const chestContainer = InventoryUtil.getContainer(this.chest);
        for(let i = 0; i < chestContainer.size; i++){
            const chestItem = chestContainer.getItem(i);
            if (!chestItem) continue;
            const family = Array.from(deficits.keys()).find((f)=>chestItem.typeId.includes(f));
            if (!family) continue;
            const remaining = deficits.get(family);
            if (remaining <= 0) continue;
            const amountToWithdraw = Math.min(remaining, chestItem.amount);
            this.operations.push({
                type: "withdraw",
                slot: i,
                amount: amountToWithdraw
            });
            deficits.set(family, remaining - amountToWithdraw);
        }
    }
    // #endregion
    // #region Deposit phases
    queueDepositInferiorGear() {
        const entityBestGear = InventoryHelper.getBestGearInInventory(this.context.entity);
        const slots = VirtualInventoryComponent.get(this.context.entity).slots;
        for(const slot in slots){
            const item = slots[slot];
            if (!item) continue;
            if (InventoryHelper.isBetterGear(item, entityBestGear) !== false) continue;
            if (GoUseChestProcedureData.NeverDepositItems.includes(item.typeId)) continue;
            this.operations.push({
                type: "deposit",
                slot: parseInt(slot)
            });
        }
    }
    queueDepositExtraItems() {
        const slots = VirtualInventoryComponent.get(this.context.entity).slots;
        const deposited = new Map();
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        for(const slot in slots){
            const item = slots[slot];
            if (!item) continue;
            // Skip gear items — handled by queueDepositInferiorGear
            if (InventoryHelper.getGearType(item.typeId)) continue;
            if (GoUseChestProcedureData.NeverDepositItems.includes(item.typeId)) continue;
            let minimumKey = item.typeId;
            let minimum = GoUseChestProcedureData.MinimumKeepAmounts[item.typeId] ?? 0;
            if (minimum === 0) {
                const families = GoUseChestProcedureData.MinimumKeepAmountsFamilies;
                const family = Object.keys(families).find((f)=>item.typeId.includes(f));
                if (family) {
                    minimum = families[family];
                    minimumKey = `family:${family}`;
                }
            }
            const entityCount = minimumKey.startsWith("family:") ? virtualInventory.countItemTypeOfFamily(minimumKey.slice("family:".length)) : virtualInventory.countItemType(item.typeId);
            const alreadyDeposited = deposited.get(minimumKey) ?? 0;
            const surplus = entityCount - alreadyDeposited - minimum;
            if (surplus <= 0) continue;
            const amountToDeposit = Math.min(item.amount, surplus);
            this.operations.push({
                type: "deposit",
                slot: parseInt(slot),
                amount: amountToDeposit
            });
            deposited.set(minimumKey, alreadyDeposited + amountToDeposit);
        }
    }
    constructor(...args){
        super(...args);
        this.intent = "afterCrafting";
        this.chest = null;
        this.operations = [];
        this.phases = [];
        this.neededIngredients = [];
        this.chestOpener = null;
        this.arrivalTick = null;
    }
}
GoUseChestProcedure.definition = {
    identifier: "procedure:go_use_chest",
    priority: GoUseChestProcedureData.Priority,
    registry,
    initialState: null
};

