import { TicksPerSecond } from "@minecraft/server";
import { PickupItemsStep } from "../steps/PickupItemsStep.js";
import TryPickupItemsProcedureData from "../../data/player-brain/procedures/TryPickupItemsProcedureData.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { PathToTargetProcedure } from "./PathToTargetProcedure.js";
import { ThrowItemProcedure } from "./ThrowItemProcedure.js";

const registry = [PickupItemsStep, ThrowItemProcedure, PathToTargetProcedure];
const IGNORED_ITEM_TAGS = ["simulated:thrown", "simulated:clutter"];
/** How far the bot looks for a drop to walk to. */
const DROP_SEARCH_RADIUS = 16;

export class TryPickupItemsProcedure extends Procedure {
    setDistanceType(type) {
        this.distanceType = type === "far" ? "far" : "near";
    }

    onEnter() {
        VirtualInventoryComponent.get(this.context.entity)?.mergeAndCompact?.();
        this.failedDropIds = new Set();
        this.currentDrop = null;
        if (this.distanceType === "far" && this.startPathToNearestDrop()) return;
        // Nothing to walk to: wait briefly so any drop at our feet is collected.
        this.setSubstate(this.enterPickupItemsStep("near"));
    }

    onExit(exitType) {
        this.currentDrop = null;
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

    findNearestDrop() {
        const entity = this.context.entity;
        if (!entity?.isValid || !entity.dimension) return null;

        let drops;
        try {
            drops = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                maxDistance: DROP_SEARCH_RADIUS,
                excludeTags: IGNORED_ITEM_TAGS
            });
        } catch {
            return null;
        }

        let nearest = null;
        let nearestDistanceSq = Infinity;
        for (const drop of drops) {
            if (!drop?.isValid) continue;
            if (this.failedDropIds?.has(drop.id)) continue;
            const dx = drop.location.x - entity.location.x;
            const dy = drop.location.y - entity.location.y;
            const dz = drop.location.z - entity.location.z;
            const distanceSq = dx * dx + dy * dy + dz * dz;
            if (distanceSq < nearestDistanceSq) {
                nearest = drop;
                nearestDistanceSq = distanceSq;
            }
        }
        return nearest;
    }

    /** Walk to the closest drop with the normal pathfinding procedure. */
    startPathToNearestDrop() {
        const drop = this.findNearestDrop();
        if (!drop) return false;
        this.currentDrop = drop;
        const pathToTarget = this.getSubstate(PathToTargetProcedure);
        pathToTarget.setTarget(drop);
        pathToTarget.setWithinRadius(TryPickupItemsProcedureData.PickupDistance);
        pathToTarget.setCanStartStaircase(false);
        pathToTarget.setCanBreakBlocks(false);
        pathToTarget.setCanPlaceBlocks(false);
        this.setSubstate(pathToTarget);
        return true;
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
        if (state.is(PathToTargetProcedure)) {
            this.currentDrop = null;
            this.setSubstate(this.enterPickupItemsStep("far"));
            return;
        }
        if (state.is(PickupItemsStep)) {
            this.currentDrop = null;
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
            return;
        }
        if (state.is(ThrowItemProcedure)) {
            if (this.distanceType === "far" && this.startPathToNearestDrop()) return;
            this.setSubstate(this.enterPickupItemsStep(this.distanceType === "far" ? "far" : "near"));
        }
    }

    onSubstateFailure(state) {
        if (state.is(PathToTargetProcedure)) {
            if (this.currentDrop?.isValid) this.failedDropIds?.add(this.currentDrop.id);
            this.currentDrop = null;
            if (this.startPathToNearestDrop()) return;
            // No reachable drops left: wait for any drop at our feet, then finish.
            this.setSubstate(this.enterPickupItemsStep("near"));
            return;
        }
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }

    constructor(...args) {
        super(...args);
        this.timeoutDuration = 30 * TicksPerSecond;
        this.distanceType = "near";
        this.currentDrop = null;
        this.failedDropIds = new Set();
    }
}

TryPickupItemsProcedure.definition = {
    identifier: "procedure:try_pickup_items",
    priority: TryPickupItemsProcedureData.Priority,
    registry,
    initialState: null
};
