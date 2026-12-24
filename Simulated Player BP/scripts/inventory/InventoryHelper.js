import { Entity, EquipmentSlot } from "@minecraft/server";
import { InventoryData } from "../data/InventoryData.js";
import VirtualInventoryComponent from "./VirtualInventoryComponent.js";
import { InventoryUtil } from "../utils/InventoryUtil.js";
import { invalidatePlayerInventory } from "./PlayerInventoryCache.js";
class InventoryHelper {
    /**
     * Returns the native player inventory container. SimulatedPlayer is a
     * minecraft:player entity, so mining/tool selection must read this container
     * directly instead of going through VirtualInventoryComponent.
     */
    static getRealPlayerContainer(entity) {
        if (entity?.typeId !== "minecraft:player") return null;
        try {
            return entity.getComponent?.("minecraft:inventory")?.container ?? null;
        } catch {
            return null;
        }
    }

    static getRealPlayerInventorySlots(entity) {
        const container = this.getRealPlayerContainer(entity);
        return container ? InventoryUtil.toArray(container) : [];
    }

    // #region Best available item getters
    static getBestAvailableHelmet(source) {
        return this.getBestAvailableItem(source, "helmet", InventoryData.ArmorPriority);
    }
    static getBestAvailableChestplate(source) {
        return this.getBestAvailableItem(source, "chestplate", InventoryData.ArmorPriority);
    }
    static getBestAvailableLeggings(source) {
        return this.getBestAvailableItem(source, "leggings", InventoryData.ArmorPriority);
    }
    static getBestAvailableBoots(source) {
        return this.getBestAvailableItem(source, "boots", InventoryData.ArmorPriority);
    }
    static getBestAvailablePickaxe(source) {
        return this.getBestAvailableItem(source, "pickaxe", InventoryData.ToolPriority);
    }
    static getBestAvailableAxe(source) {
        return this.getBestAvailableItem(source, "axe", InventoryData.ToolPriority);
    }
    static getBestAvailableShovel(source) {
        return this.getBestAvailableItem(source, "shovel", InventoryData.ToolPriority);
    }
    static getBestAvailableSword(source) {
        return this.getBestAvailableItem(source, "sword", InventoryData.ToolPriority);
    }
    static getBestAvailableWeapon(source) {
        const bestSword = InventoryHelper.getBestAvailableSword(source);
        const bestAxe = InventoryHelper.getBestAvailableAxe(source);
        return bestSword ?? bestAxe ?? null;
    }
    static getBestAvailableToolForBlock(block, entity) {
        if (block.hasTag("minecraft:is_axe_item_destructible")) {
            return this.getBestAvailableAxe(entity);
        }
        if (block.hasTag("minecraft:is_pickaxe_item_destructible")) {
            return this.getBestAvailablePickaxe(entity);
        }
        if (block.hasTag("minecraft:is_shovel_item_destructible")) {
            return this.getBestAvailableShovel(entity);
        }
        return null;
    }
    static getBestAvailableItem(source, itemType, priority) {
        for (const materialType of priority){
            const itemId = `minecraft:${materialType}_${itemType}`;
            const result = this.findItemType(source, itemId);
            if (result) return result;
        }
        return null;
    }
    static getBestAvailablePathingBlock(source, isBridging = false) {
        for (const [blockId, canBridge] of Object.entries(InventoryData.PathingBlockPriorities)){
            if (!canBridge && isBridging) continue;
            const result = this.findItemType(source, blockId);
            if (result) return result;
        }
        return null;
    }
    static getBestAvailableFood(source) {
        for (const foodId of Object.keys(InventoryData.FoodPriority)){
            const result = this.findItemType(source, foodId);
            if (result) return result;
        }
        return null;
    }
    static getBestItemToSmelt(source) {
        for (const materialType of InventoryData.SmeltingPriority){
            const result = this.findItemType(source, materialType);
            if (result) return result;
        }
        return null;
    }
    // #endregion
    // #region Gear
    static getBestGearInInventory(source) {
        const best = new Map();
        let slots;
        if (source?.typeId === "minecraft:player") slots = this.getRealPlayerInventorySlots(source);
        else if (source instanceof Entity) slots = VirtualInventoryComponent.get(source).slots;
        else slots = InventoryUtil.toArray(InventoryUtil.getContainer(source));
        for(const slot in slots){
            const item = slots[slot];
            if (!item) continue;
            const data = InventoryHelper.getGearData(item);
            if (!data) continue;
            const current = best.get(data.type);
            const slotData = {
                ...data,
                slot: parseInt(slot)
            };
            if (!current || data.tier < current.tier) best.set(data.type, slotData);
        }
        return best;
    }
    static getGearData(item) {
        const type = InventoryHelper.getGearType(item.typeId);
        if (!type) return null;
        const priority = InventoryData.GearPriorities[type];
        const tier = InventoryHelper.getTierIndex(item.typeId, priority);
        if (tier === -1) return null;
        return {
            item,
            tier,
            type: type
        };
    }
    static getGearType(itemId) {
        for (const type of Object.keys(InventoryData.GearPriorities)){
            if (!itemId.endsWith(`_${type}`)) continue;
            return type;
        }
        return null;
    }
    static isGear(itemId) {
        return InventoryHelper.getGearType(itemId) !== null;
    }
    /** Returns `true` if better, `false` if inferior, `null` if same tier or not a tool/armor. */ static isBetterGear(item, bestGear) {
        const gearData = InventoryHelper.getGearData(item);
        if (!gearData) return null;
        const bestGearData = bestGear.get(gearData.type);
        if (!bestGearData) return true;
        // Smaller number = better tier
        if (gearData.tier > bestGearData.tier) return false;
        if (gearData.tier < bestGearData.tier) return true;
        return null;
    }
    // #endregion
    //#region Item value
    /**
     * Returns a numeric value score for an item based on its type ID.
     * Higher value means the item is more worth keeping.
     */ static getItemValue(typeId) {
        const exact = InventoryData.ExactItemValues[typeId];
        if (exact !== undefined) return exact;
        for (const [substring, value] of InventoryData.SubstringItemValues){
            if (typeId.includes(substring)) return value;
        }
        return InventoryData.DefaultItemValue;
    }
    /**
     * Finds the lowest-value item slot in an entity's inventory.
     * Returns the slot index and item, or null if inventory is empty.
     */ static findLowestValueSlot(entity) {
        const slots = entity?.typeId === "minecraft:player"
            ? this.getRealPlayerInventorySlots(entity)
            : (VirtualInventoryComponent.get(entity)?.slots ?? []);
        let lowest = null;
        for(const slot in slots){
            const item = slots[slot];
            if (!item) continue;
            const value = this.getItemValue(item.typeId);
            if (!lowest || value < lowest.score) {
                lowest = {
                    slot: parseInt(slot),
                    item,
                    score: value
                };
            }
        }
        return lowest;
    }
    static getHighestGroundItemValue(items) {
        let highest = 0;
        for (const item of items){
            const component = item.getComponent("minecraft:item");
            if (!component) continue;
            const value = InventoryHelper.getItemValue(component.itemStack.typeId);
            if (value > highest) highest = value;
        }
        return highest;
    }
    // #endregion
    //#region Misc
    static getTorches(source) {
        return this.findItemType(source, "minecraft:torch");
    }
    static getTierIndex(itemId, priority) {
        return priority.findIndex((tier)=>itemId.includes(tier));
    }
    static findItemType(source, typeId) {
        // Simulated Players use the real Player inventory container. Do not
        // resolve their tools through VirtualInventoryComponent/PlayerInventoryAdapter.
        if (source?.typeId === "minecraft:player") {
            const inventory = this.getRealPlayerContainer(source);
            if (!inventory || !typeId) return null;
            try {
                for (let slot = 0; slot < inventory.size; slot++) {
                    const item = inventory.getItem(slot);
                    if (item?.typeId === typeId) return item;
                }
            } catch {
                return null;
            }
            return null;
        }
        if (source instanceof Entity) return VirtualInventoryComponent.get(source)?.findItemType(typeId) ?? null;
        return InventoryUtil.findFirstItem(source, typeId)?.itemStack ?? null;
    }
    static getArmorSlot(item) {
        const id = item.typeId;
        if (id.endsWith("_helmet")) return EquipmentSlot.Head;
        if (id.endsWith("_chestplate")) return EquipmentSlot.Chest;
        if (id.endsWith("_leggings")) return EquipmentSlot.Legs;
        if (id.endsWith("_boots")) return EquipmentSlot.Feet;
        return null;
    }
    static hasPickaxeForFeature(entity, featureType) {
        const requiredPickaxe = InventoryData.FeatureTypeToRequiredPickaxe[featureType];
        if (!requiredPickaxe) return true; // No pickaxe required for this feature type
        const requiredTierIndex = InventoryHelper.getTierIndex(requiredPickaxe, InventoryData.ToolPriority);
        const bestPickaxe = InventoryHelper.getBestAvailablePickaxe(entity);
        if (!bestPickaxe) return false;
        const bestTierIndex = InventoryHelper.getTierIndex(bestPickaxe.typeId, InventoryData.ToolPriority);
        if (bestTierIndex !== -1 && bestTierIndex <= requiredTierIndex) return true;
        return false;
    }
    static hasFoodInInventory(entity) {
        const foodOptions = Object.keys(InventoryData.FoodPriority);
        if (entity?.typeId === "minecraft:player") {
            // Scan the container once instead of once per food type.
            const inventory = this.getRealPlayerContainer(entity);
            if (!inventory) return false;
            try {
                for (let slot = 0; slot < inventory.size; slot++) {
                    const item = inventory.getItem(slot);
                    if (item && foodOptions.includes(item.typeId)) return true;
                }
            } catch {
                return false;
            }
            return false;
        }
        const virtualInventory = VirtualInventoryComponent.get(entity);
        return foodOptions.some((food)=>virtualInventory.hasItemType(food));
    }
    static getInventorySnapshot(entity) {
        const inventory = InventoryUtil.getContainer(entity);
        return Array.from({
            length: inventory.size
        }, (_, i)=>inventory.getItem(i)?.clone());
    }
    static restoreInventorySnapshot(entity, inventorySnapshot) {
        const inventory = InventoryUtil.getContainer(entity);
        for(let i = 0; i < inventorySnapshot.length; i++){
            inventory.setItem(i, inventorySnapshot[i]?.clone());
        }
        invalidatePlayerInventory(entity);
    }
}
export { InventoryHelper as default };
