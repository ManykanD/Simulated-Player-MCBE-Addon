import { BlockPermutation } from "@minecraft/server";
import { LocationVar } from "../Context/LocationVar.js";
import CraftItemsProcedureData from "../../data/player-brain/Procedures/CraftItemsProcedureData.js";
import CraftingHelper from "../../helpers/CraftingHelper.js";
import V3 from "../../helpers/vectors/V3.js";
import RotationHelper from "../../helpers/RotationHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { CraftItemProcedure } from "./CraftItemProcedure.js";
import { GoBuildBlockProcedure } from "./GoBuildBlockProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";
import { EntityStore } from "../../store/EntityStore.js";
const registry = [
    GoBuildBlockProcedure,
    PathToNodeProcedure,
    CraftItemProcedure
];
export class CraftItemsProcedure extends Procedure {
    setIsInHome(isInHome) {
        this.isInHome = isInHome;
    }
    addItemToQueue(itemId, amount = 1) {
        //Enforce no duplicates in the queue
        if (this.itemQueue.some((entry)=>entry.id === itemId)) return;
        const wasEmpty = this.itemQueue.length === 0;
        this.itemQueue.push(this.createEntry(itemId, amount));
        if (this.isActive && wasEmpty) {
            this.determineNextCraft();
        }
    }
    prependItemToQueue(itemId, amount = 1) {
        //Enforce no duplicates in the queue
        if (this.itemQueue.some((entry)=>entry.id === itemId)) return;
        const wasEmpty = this.itemQueue.length === 0;
        this.itemQueue.unshift(this.createEntry(itemId, amount));
        if (this.isActive && wasEmpty) {
            this.determineNextCraft();
        }
    }
    hasItemInQueue(itemId) {
        return this.itemQueue.some((entry)=>entry.id === itemId);
    }
    removeItemFromQueue(itemId, itemCount) {
        const recipe = CraftingHelper.getRecipeForResult(itemId);
        let craftsToRemove = Math.floor(itemCount / (recipe?.result.amount ?? 1));
        for(let i = 0; i < this.itemQueue.length && craftsToRemove > 0; i++){
            const entry = this.itemQueue[i];
            if (entry.id !== itemId) continue;
            if (entry.remainingCrafts > craftsToRemove) {
                entry.remainingCrafts -= craftsToRemove;
                break;
            } else {
                craftsToRemove -= entry.remainingCrafts;
                this.itemQueue.splice(i, 1);
                i--;
            }
        }
    }
    clearQueue() {
        this.itemQueue.length = 0;
    }
    createEntry(itemId, amount) {
        const recipe = CraftingHelper.getRecipeForResult(itemId);
        const remainingCrafts = Math.ceil(amount / (recipe?.result.amount ?? 1));
        return {
            id: itemId,
            remainingCrafts
        };
    }
    onEnter(memory) {
                this.isCraftingAtTable = false;
        this.craftingTableLocation = null;
        this.ownsCraftingTable = false;
        if (memory) {
            this.restoreMemory(memory);
        }
        this.refreshCraftingTableOwnership();
        if (!this.ownsCraftingTable) this.validateExistingOwnedCraftingTable();
        this.determineNextCraft();
    }
    restoreMemory(memory) {
        if (this.itemQueue.length === 0) {
            for (const entry of memory.itemQueue ?? []){
                this.itemQueue.push(entry);
            }
        }
        if (!this.craftingTableLocation && memory.craftingTableLocation) {
            this.craftingTableLocation = V3.fromSerializedLocation(memory.craftingTableLocation);
        }
    }
    createMemory() {
        return {
            itemQueue: [
                ...this.itemQueue
            ],
            craftingTableLocation: this.craftingTableLocation?.toJSON() ?? null
        };
    }
    refreshCraftingTableOwnership() {
        if (!this.ownsCraftingTable) return;
        if (!this.craftingTableLocation) {
            this.ownsCraftingTable = false;
            return;
        }
        const block = BlockUtils.fromV3(this.craftingTableLocation);
        if (block?.type.id === CraftItemsProcedure.CraftingTableId) return;
        this.ownsCraftingTable = false;
    }
    validateExistingOwnedCraftingTable() {
        const craftingTableLocation = EntityStore.get(this.context.entity, "ownedCraftingTableLocation");
        if (!craftingTableLocation) return;
        const location = new V3(craftingTableLocation).setDimension(overworld);
        const block = BlockUtils.fromV3(location);
        if (block?.type.id !== CraftItemsProcedure.CraftingTableId) {
            EntityStore.set(this.context.entity, "ownedCraftingTableLocation", null);
            return;
        }
        this.craftingTableLocation = location;
        this.ownsCraftingTable = true;
    }
    clearOwnedCraftingTable() {
        EntityStore.set(this.context.entity, "ownedCraftingTableLocation", null);
        this.craftingTableLocation = null;
        this.ownsCraftingTable = false;
    }
    setCraftingTableAsOwned(craftingTableLocation) {
        this.craftingTableLocation = craftingTableLocation;
        this.ownsCraftingTable = true;
        EntityStore.set(this.context.entity, "ownedCraftingTableLocation", craftingTableLocation.toJSON());
    }
    onActiveTick() {
        if (this.currentSubstate?.is(PathToNodeProcedure)) return this.whilePathing();
        if (this.isCraftingAtTable && this.craftingTableLocation) {
            RotationHelper.lookAtLocation(this.context.entity, this.craftingTableLocation);
        } else {
            RotationHelper.lookAtHands(this.context.entity);
        }
    }
    whilePathing() {
        if (this.activeTicks % CraftItemsProcedureData.CanHighlightCheckDuration !== 0) return;
        if (!this.craftingTableLocation) return;
        const block = BlockUtils.fromV3(this.craftingTableLocation);
        if (BlockUtils.canHighlightBlock(this.context.entity, block)) this.onSubstateComplete(this.currentSubstate);
    }
    ensureCraftingTable() {
        const existingTable = this.getCraftingTableInRange();
        if (existingTable) {
            this.goToExistingCraftingTable(existingTable);
            return;
        }
        this.craftOrBuildNewCraftingTable();
    }
    goToExistingCraftingTable(existingTable) {
        if (this.ownsCraftingTable && this.craftingTableLocation && !this.craftingTableLocation.sharesBlockWith(existingTable)) {
            this.ownsCraftingTable = false;
        }
        this.craftingTableLocation = existingTable;
        const block = BlockUtils.fromV3(this.craftingTableLocation);
        const canUseTableNow = block && BlockUtils.canHighlightBlock(this.context.entity, block);
        if (canUseTableNow) {
            this.startNextCraft();
        } else {
            const pathToNodeProcedure = this.getSubstate(PathToNodeProcedure);
            pathToNodeProcedure.setPrimaryLocation(this.craftingTableLocation);
            pathToNodeProcedure.setCanBreakBlocks(!this.isInHome);
            pathToNodeProcedure.setCanPlaceBlocks(true);
            this.setSubstate(pathToNodeProcedure);
        }
    }
    craftOrBuildNewCraftingTable() {
        const hasCraftingTableInInventory = VirtualInventoryComponent.get(this.context.entity).hasItemType(CraftItemsProcedure.CraftingTableId);
        if (!hasCraftingTableInInventory) {
            this.itemQueue.unshift({
                id: CraftItemsProcedure.CraftingTableId,
                remainingCrafts: 1
            });
            this.determineNextCraft();
            return;
        }
        const goBuildBlockProcedure = this.getSubstate(GoBuildBlockProcedure);
        goBuildBlockProcedure.setPermutation(BlockPermutation.resolve(CraftItemsProcedure.CraftingTableId));
        goBuildBlockProcedure.setRemoveFromInventory(true);
        goBuildBlockProcedure.setIsInHome(this.isInHome);
        this.setSubstate(goBuildBlockProcedure);
    }
    getCraftingTableInRange() {
        const entityLocation = this.context.getValue(LocationVar).$.floor();
        const radius = CraftItemsProcedureData.CraftingTableSearchRadius;
        const filter = {
            includeTypes: [
                CraftItemsProcedure.CraftingTableId
            ]
        };
        const blocks = BlockUtils.getBlocksInVolume(entityLocation, radius, filter);
        if (blocks.getCapacity() === 0) return null;
        const location = blocks.getBlockLocationIterator().next().value;
        if (!location) return null;
        return new V3(location).setDimension(overworld);
    }
    determineNextCraft() {
        const resolving = new Set();
        while (this.itemQueue.length > 0) {
            const entry = this.itemQueue[0];
            if (resolving.has(entry.id)) {
                console.warn(`[Brain] crafting recipe dependency cycle detected at ${entry.id}`);
                return this.broadcastSignal("onFailure");
            }
            resolving.add(entry.id);

            const recipe = CraftingHelper.getRecipeForResult(entry.id);
            if (!recipe) return this.broadcastSignal("onFailure");
            const missingIngredients = [];
            let hasMissingBaseIngredient = false;
            for (const ingredient of recipe.ingredients) {
                const totalNeeded = entry.remainingCrafts * ingredient.amount;
                const currentCount = CraftingHelper.getItemCountForIngredient(this.context.entity, ingredient);
                if (currentCount >= totalNeeded) continue;
                const ingredientRecipe = CraftingHelper.getRecipeForResult(ingredient.id);
                if (!ingredientRecipe) {
                    hasMissingBaseIngredient = true;
                    continue;
                }
                const missingAmount = totalNeeded - currentCount;
                const remainingCrafts = Math.ceil(missingAmount / ingredientRecipe.result.amount);
                missingIngredients.push({ id: ingredient.id, remainingCrafts });
            }

            if (missingIngredients.length > 0) {
                if (missingIngredients.some((ingredient) => resolving.has(ingredient.id))) {
                    console.warn(`[Brain] crafting recipe dependency cycle detected at ${entry.id}`);
                    return this.broadcastSignal("onFailure");
                }
                this.itemQueue.unshift(...missingIngredients);
                continue;
            }
            if (hasMissingBaseIngredient) return this.broadcastSignal("onFailure");
            return this.startNextCraft();
        }
        return this.broadcastSignal("onComplete");
    }
    shouldEnsureCraftingTable() {
        //Already queued to craft a table
        for (const entry of this.itemQueue){
            if (entry.id === CraftItemsProcedure.CraftingTableId) return false;
        }
        //Already have a crafting table
        if (this.craftingTableLocation) {
            const block = BlockUtils.fromV3(this.craftingTableLocation);
            //Block is no longer a crafting table
            if (block?.type.id !== CraftItemsProcedure.CraftingTableId) {
                if (this.ownsCraftingTable) this.clearOwnedCraftingTable();
                else this.craftingTableLocation = null;
                return true;
            }
            //Crafting table is out of reach/line of sight
            if (!BlockUtils.canHighlightBlock(this.context.entity, block)) return true;
            //Table is valid and accessible, no need to ensure
            return false;
        }
        for (const entry of this.itemQueue){
            if (CraftingHelper.doesItemRequireCraftingTable(entry.id)) return true;
        }
        //Item doesn't require a crafting table
        return false;
    }
    startNextCraft() {
        if (this.shouldEnsureCraftingTable()) {
            this.ensureCraftingTable();
            return;
        }
        // peek (shifted only after remainingCrafts hits 0)
        const entry = this.itemQueue[0];
        this.isCraftingAtTable = this.craftingTableLocation !== null;
        this.getSubstate(CraftItemProcedure).setItemId(entry.id);
        this.setSubstate(this.getSubstate(CraftItemProcedure));
    }
    onSubstateComplete(state) {
        if (state.is(GoBuildBlockProcedure)) {
            const craftingTableLocation = this.getSubstate(GoBuildBlockProcedure).location;
            if (craftingTableLocation) this.setCraftingTableAsOwned(craftingTableLocation);
            this.startNextCraft();
        } else if (state.is(PathToNodeProcedure)) {
            this.startNextCraft();
        } else if (state.is(CraftItemProcedure)) {
            const entry = this.itemQueue[0];
            entry.remainingCrafts--;
            if (entry.remainingCrafts > 0) {
                this.startNextCraft();
            } else {
                this.itemQueue.shift();
                if (this.itemQueue.length === 0) {
                    this.broadcastSignal("onComplete");
                } else {
                    this.determineNextCraft();
                }
            }
        }
    }
    onSubstateFailure(state) {
                if (state.is(PathToNodeProcedure)) {
            //Give up and place a crafting table instead
            this.craftOrBuildNewCraftingTable();
            return;
        }
                this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.itemQueue = [];
        this.craftingTableLocation = null;
        this.ownsCraftingTable = false;
        this.isCraftingAtTable = false;
        this.isInHome = false;
    }
}
CraftItemsProcedure.definition = {
    identifier: "procedure:craft_items",
    priority: CraftItemsProcedureData.Priority,
    registry,
    initialState: null
};
CraftItemsProcedure.CraftingTableId = "minecraft:crafting_table";

