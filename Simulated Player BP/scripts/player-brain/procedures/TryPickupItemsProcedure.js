import { TicksPerSecond } from "@minecraft/server";
import { PickupItemsStep } from "../steps/PickupItemsStep.js";
import TryPickupItemsProcedureData from "../../data/player-brain/procedures/TryPickupItemsProcedureData.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { ThrowItemProcedure } from "./ThrowItemProcedure.js";

const registry = [PickupItemsStep, ThrowItemProcedure];
const IGNORED_ITEM_TAGS = ["simulated:thrown", "simulated:clutter"];

export class TryPickupItemsProcedure extends Procedure {
    setDistanceType(type) {
        this.distanceType = type === "far" ? "far" : "near";
    }

    onEnter() {
        VirtualInventoryComponent.get(this.context.entity)?.mergeAndCompact?.();
        // PickupItemsStep walks to the nearest drop for "far"; "near" only waits.
        this.setSubstate(this.enterPickupItemsStep(this.distanceType));
    }

    onExit(exitType) {
        if (exitType !== ExitType.Standard) return;
        VirtualInventoryComponent.get(this.context.entity)?.mergeAndCompact?.();
    }

    onActiveTick() {
        if (this.currentSubstate?.is(ThrowItemProcedure)) return;
        this.tryPickupNearbyItems();
        if (this.activeTicks % TryPickupItemsProcedureData.ItemMagnetInterval === 0) {
            this.applyItemMagnet();
        }
    }

    enterPickupItemsStep(distanceType) {
        const pickupItemsStep = this.getSubstate(PickupItemsStep);
        pickupItemsStep.setDistanceType(distanceType);
        return pickupItemsStep;
    }

    applyItemMagnet() {
        const entity = this.context.entity;
        if (!entity?.isValid || !entity.dimension) return;

        let nearbyItems;
        try {
            nearbyItems = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                excludeTags: IGNORED_ITEM_TAGS,
                maxDistance: TryPickupItemsProcedureData.ItemMagnetDistance
            });
        } catch {
            return;
        }

        for (const item of nearbyItems) {
            if (!item?.isValid) continue;
            try { item.teleport(entity.location); } catch { /* item may have despawned */ }
        }
    }

    tryPickupNearbyItems() {
        const entity = this.context.entity;
        const virtualInventory = VirtualInventoryComponent.get(entity);
        if (!entity?.isValid || !entity.dimension || !virtualInventory) return;

        const ownerTag = `simulated:owner.${entity.nameTag}`;
        let nearbyItems;
        try {
            nearbyItems = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                excludeTags: IGNORED_ITEM_TAGS,
                maxDistance: TryPickupItemsProcedureData.PickupDistance
            });
        } catch {
            return;
        }
        for (const item of nearbyItems) {
            if (!item?.isValid) continue;
            try {
                if (item.hasTag(ownerTag)) item.removeTag(ownerTag);
            } catch {}

            let itemStack;
            try { itemStack = item.getComponent("minecraft:item")?.itemStack; } catch {}
            if (!itemStack) continue;

            let canFit = true;
            try { canFit = virtualInventory.hasSpaceForItemStack(itemStack); } catch {}
            if (canFit) continue;
            if (this.tryThrowLowerValueItem(itemStack)) return;
        }
    }

    tryThrowLowerValueItem(groundItem) {
        const groundItemValue = InventoryHelper.getItemValue(groundItem.typeId);
        const lowestInventoryValue = InventoryHelper.findLowestValueSlot(this.context.entity);
        if (!lowestInventoryValue || lowestInventoryValue.score >= groundItemValue) return false;

        const throwItemProcedure = this.getSubstate(ThrowItemProcedure);
        throwItemProcedure.setSlot(lowestInventoryValue.slot);
        this.setSubstate(throwItemProcedure);
        return true;
    }

    onSubstateComplete(state) {
        if (state.is(PickupItemsStep)) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
            return;
        }
        if (state.is(ThrowItemProcedure)) {
            this.setSubstate(this.enterPickupItemsStep(this.distanceType));
        }
    }

    onSubstateFailure() {
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }

    constructor(...args) {
        super(...args);
        this.timeoutDuration = 30 * TicksPerSecond;
        this.distanceType = "near";
    }
}

TryPickupItemsProcedure.definition = {
    identifier: "procedure:try_pickup_items",
    priority: TryPickupItemsProcedureData.Priority,
    registry,
    initialState: null
};
