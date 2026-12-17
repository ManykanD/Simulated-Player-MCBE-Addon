import { ItemStack } from "@minecraft/server";
import { NearestHomeVar } from "../Context/NearestHomeVar.js";
import { CraftItemsProcedure } from "./CraftItemsProcedure.js";
import { GoUseChestsProcedure } from "./GoUseChestsProcedure.js";
import { GoUseFurnaceProcedure } from "./GoUseFurnaceProcedure.js";
import SPBData from "../../data/SPBData.js";
import GoUseFurnaceProcedureData from "../../data/player-brain/Procedures/GoUseFurnaceProcedureData.js";
import UseTablesProcedureData from "../../data/player-brain/Procedures/UseTablesProcedureData.js";
import CraftingHelper from "../../helpers/CraftingHelper.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { MineBlocksProcedure } from "./MineBlocksProcedure.js";
const registry = [
    CraftItemsProcedure,
    GoUseFurnaceProcedure,
    GoUseChestsProcedure,
    MineBlocksProcedure
];
export class UseTablesProcedure extends Procedure {
    setCanSmelt(canSmelt) {
        this.canSmelt = canSmelt;
    }
    isInHome() {
        const nearestHome = this.context.getValue(NearestHomeVar);
        if (!nearestHome) return false;
        return nearestHome.distance <= SPBData.InHomeRadius;
    }
    onEnter() {
                this.missingIngredient = null;
        this.afterChestAction = null;
        this.afterFurnaceAction = null;
        this.pendingExitSignal = null;
        const isInHome = this.isInHome();
        if (isInHome) {
            this.afterFurnaceAction = "startUsingChests";
            const goUseFurnace = this.getSubstate(GoUseFurnaceProcedure);
            goUseFurnace.setFurnaceIntent("withdraw");
            this.setSubstate(goUseFurnace);
        } else {
            this.setSubstate(this.getSubstate(CraftItemsProcedure));
        }
    }
    onSubstateComplete(state) {
        if (state.is(GoUseChestsProcedure)) this.handleAfterChest();
        else if (state.is(CraftItemsProcedure)) this.finishWithSignal("onComplete");
        else if (state.is(GoUseFurnaceProcedure)) this.handleAfterSmelt(true);
        else if (state.is(MineBlocksProcedure)) this.handleAfterMining();
    }
    onSubstateFailure(state) {
                if (state.is(GoUseChestsProcedure)) this.handleAfterChest();
        else if (state.is(CraftItemsProcedure)) this.handleCraftFailure();
        else if (state.is(GoUseFurnaceProcedure)) this.handleAfterSmelt(false);
        else if (state.is(MineBlocksProcedure)) {
            this.setSubstate(null);
            if (this.pendingExitSignal) {
                const signal = this.pendingExitSignal;
                this.pendingExitSignal = null;
                return this.broadcastSignal(signal);
            }
                    this.broadcastSignal("onFailure");
        } else this.tryCleanUpTablesAndExitWithSignal("onFailure");
    }
    handleAfterMining() {
        this.setSubstate(null);
        if (this.tryDestroyCraftingTable()) return;
        if (this.pendingExitSignal) {
            const signal = this.pendingExitSignal;
            this.pendingExitSignal = null;
            return this.finishWithSignal(signal);
        }
    }
    handleAfterChest() {
        const action = this.afterChestAction;
        this.afterChestAction = null;
        switch(action){
            case "startCrafting":
                this.startCrafting();
                break;
            case "startUsingFurnace":
                if (this.tryStartExtraSmelt()) return;
                this.tryCleanUpTablesAndExitWithSignal("onComplete");
                break;
            case "onComplete":
                this.tryCleanUpTablesAndExitWithSignal("onComplete");
                break;
            case "onFailure":
                this.tryCleanUpTablesAndExitWithSignal("onFailure");
                break;
        }
    }
    startCrafting() {
        const craftItems = this.getSubstate(CraftItemsProcedure);
        craftItems.setIsInHome(this.isInHome());
        this.setSubstate(craftItems);
    }
    handleAfterSmelt(wasSuccessful) {
        const action = this.afterFurnaceAction;
        this.afterFurnaceAction = null;
        switch(action){
            case "startUsingChests":
                this.afterChestAction = "startCrafting";
                // eslint-disable-next-line no-case-declarations
                const goUseChest = this.getSubstate(GoUseChestsProcedure);
                goUseChest.setIntent("beforeCrafting");
                goUseChest.setNeededIngredients(this.resolveNeededIngredients());
                this.setSubstate(goUseChest);
                break;
            case "startCrafting":
                if (!wasSuccessful) return this.handleSmeltFailure();
                this.startCrafting();
                break;
            case "onComplete":
                this.tryCleanUpTablesAndExitWithSignal("onComplete");
                break;
        }
    }
    tryStartExtraSmelt() {
        const bestItemToSmelt = InventoryHelper.getBestItemToSmelt(this.context.entity);
        if (!bestItemToSmelt) return false;
        this.afterFurnaceAction = "onComplete";
        const smeltSubstate = this.getSubstate(GoUseFurnaceProcedure);
        smeltSubstate.setIsInHome(this.isInHome());
        smeltSubstate.setShouldWaitForSmeltCompletion(false);
        smeltSubstate.setItemToSmelt(bestItemToSmelt);
        smeltSubstate.setFurnaceIntent("smeltItems");
        this.setSubstate(smeltSubstate);
        return true;
    }
    finishWithSignal(signal) {
        if (!this.isInHome()) return this.tryCleanUpTablesAndExitWithSignal(signal);
        this.afterChestAction = signal === "onComplete" ? "startUsingFurnace" : "onFailure";
        const goUseChest = this.getSubstate(GoUseChestsProcedure);
        goUseChest.setIntent("afterCrafting");
        this.setSubstate(goUseChest);
    }
    handleCraftFailure() {
        const craftingSubstate = this.getSubstate(CraftItemsProcedure);
        const failedEntry = craftingSubstate.itemQueue[0];
        if (!failedEntry) return this.fail(null);
        const recipe = CraftingHelper.getRecipeForResult(failedEntry.id);
        const resultAmount = recipe?.result.amount ?? 1;
        const totalAmount = failedEntry.remainingCrafts * resultAmount;
        const resultItem = {
            id: failedEntry.id,
            amount: totalAmount
        };
        const missingIngredient = CraftingHelper.getFirstMissingBaseIngredient(resultItem, this.context.entity);
        if (missingIngredient === null) return this.fail(null);
        const oreToSmelt = this.getOreToSmelt(missingIngredient);
        if (oreToSmelt && this.canSmelt) {
            this.afterFurnaceAction = "startCrafting";
            const smeltingSubstate = this.getSubstate(GoUseFurnaceProcedure);
            smeltingSubstate.setIsInHome(this.isInHome());
            smeltingSubstate.setItemToSmelt(oreToSmelt);
            smeltingSubstate.setShouldWaitForSmeltCompletion(true);
            smeltingSubstate.setFurnaceIntent("smeltItems");
            this.setSubstate(smeltingSubstate);
            return;
        }
        this.fail(missingIngredient);
    }
    handleSmeltFailure() {
        const smeltState = this.getSubstate(GoUseFurnaceProcedure);
        switch(smeltState.failureReason){
            case "noFurnace":
                this.getSubstate(CraftItemsProcedure).prependItemToQueue("minecraft:furnace");
                this.startCrafting();
                break;
            case "noFuel":
                this.fail({
                    id: "minecraft:coal",
                    amount: 1
                });
                break;
            default:
                this.finishWithSignal("onFailure");
                break;
        }
    }
    getOreToSmelt(ingredient) {
        const oreType = CraftingHelper.getRawMaterialFromSmeltedMaterialType(ingredient.id);
        if (!oreType) return null;
        if (VirtualInventoryComponent.get(this.context.entity).countItemType(oreType) < ingredient.amount) return null;
        return new ItemStack(oreType, ingredient.amount);
    }
    resolveNeededIngredients() {
        const totals = new Map();
        this.resolveNeededCraftingIngredients(totals);
        const totalSmeltsNeeded = this.resolveNeededOres(totals);
        this.resolveNeededFuel(totals, totalSmeltsNeeded);
        return Array.from(totals.entries()).map(([id, amount])=>({
                id,
                amount
            }));
    }
    resolveNeededCraftingIngredients(totals) {
        for (const entry of this.getSubstate(CraftItemsProcedure).itemQueue){
            const recipe = CraftingHelper.getRecipeForResult(entry.id);
            const amount = entry.remainingCrafts * recipe.result.amount;
            const ingredients = CraftingHelper.getAllCraftingTreeIngredients({
                id: entry.id,
                amount
            });
            for (const { id, amount } of ingredients){
                const currentTotal = totals.get(id) ?? 0;
                totals.set(id, currentTotal + amount);
            }
        }
    }
    resolveNeededOres(totals) {
        let totalSmeltsNeeded = 0;
        for (const [id, amount] of [
            ...totals.entries()
        ]){
            const oreType = CraftingHelper.getRawMaterialFromSmeltedMaterialType(id);
            if (!oreType) continue;
            totals.set(oreType, (totals.get(oreType) ?? 0) + amount);
            totalSmeltsNeeded += amount;
        }
        return totalSmeltsNeeded;
    }
    resolveNeededFuel(totals, totalSmeltsNeeded) {
        if (totalSmeltsNeeded <= 0) return;
        const fuelEntries = Object.entries(GoUseFurnaceProcedureData.FuelDurationMap);
        for (const [fuelTypeId, fuelDuration] of fuelEntries){
            const fuelIngredient = {
                id: fuelTypeId,
                amount: Math.ceil(totalSmeltsNeeded / fuelDuration)
            };
            totals.set(fuelIngredient.id, (totals.get(fuelIngredient.id) ?? 0) + fuelIngredient.amount);
        }
    }
    fail(missingIngredient) {
        this.missingIngredient = missingIngredient;
        this.finishWithSignal("onFailure");
    }
    tryCleanUpTablesAndExitWithSignal(signal) {
        //Already destroying a table
        if (this.getSubstate(MineBlocksProcedure).isActive) return;
        if (this.tryDestroyFurnace() || this.tryDestroyCraftingTable()) {
            this.pendingExitSignal = signal;
            return;
        }
        this.setSubstate(null);
        this.broadcastSignal(signal);
    }
    tryDestroyFurnace() {
        if (this.isInHome()) return false;
        const goUseFurnace = this.getSubstate(GoUseFurnaceProcedure);
        if (!goUseFurnace.ownsFurnace) goUseFurnace.validateExistingOwnedFurnace();
        if (!goUseFurnace.ownsFurnace || !goUseFurnace.furnace) return false;
        if (!GoUseFurnaceProcedure.isFurnace(goUseFurnace.furnace)) return false;
        const mineBlocksProcedure = this.getSubstate(MineBlocksProcedure);
        mineBlocksProcedure.setBlocks([
            goUseFurnace.furnace
        ]);
        goUseFurnace.clearOwnedFurnace();
        this.setSubstate(mineBlocksProcedure);
        return true;
    }
    tryDestroyCraftingTable() {
        if (this.isInHome()) return false;
        const craftItemsProcedure = this.getSubstate(CraftItemsProcedure);
        if (!craftItemsProcedure.ownsCraftingTable) craftItemsProcedure.validateExistingOwnedCraftingTable();
        if (!craftItemsProcedure.ownsCraftingTable || !craftItemsProcedure.craftingTableLocation) return false;
        const craftingTableBlock = BlockUtils.fromV3(craftItemsProcedure.craftingTableLocation);
        if (!craftingTableBlock || craftingTableBlock.type.id !== CraftItemsProcedure.CraftingTableId) return false;
        const mineBlocksProcedure = this.getSubstate(MineBlocksProcedure);
        mineBlocksProcedure.setBlocks([
            craftingTableBlock
        ]);
        craftItemsProcedure.clearOwnedCraftingTable();
        this.setSubstate(mineBlocksProcedure);
        return true;
    }
    constructor(...args){
        super(...args);
        this.missingIngredient = null;
        this.afterChestAction = null;
        this.afterFurnaceAction = null;
        this.canSmelt = true;
        this.pendingExitSignal = null;
    }
}
UseTablesProcedure.definition = {
    identifier: "procedure:use_tables",
    priority: UseTablesProcedureData.Priority,
    registry,
    initialState: null
};

