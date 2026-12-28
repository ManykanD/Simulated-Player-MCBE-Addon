import { EquipmentSlot, ItemStack } from "@minecraft/server";
import { EquipItemStep } from "../steps/EquipItemStep.js";
import { PlayerActions } from "../steps/PlayerActions.js";
import SwapToItemProcedureData from "../../data/player-brain/procedures/SwapToItemProcedureData.js";
import { InventoryData } from "../../data/InventoryData.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
const registry = [
    EquipItemStep
];
export class SwapToItemProcedure extends Procedure {
    setItem(item) {
        if (this.isActive) return;
        this.emptyHand = false;
        this.item = item;
    }
    setEmptyHand() {
        if (this.isActive) return;
        this.item = null;
        this.emptyHand = true;
    }
    setShouldScroll(shouldScroll) {
        if (this.isActive) return;
        this.shouldScroll = shouldScroll;
    }
    setHoldDuration(duration) {
        if (this.isActive) return;
        this.holdDuration = duration;
    }
    setWarmupDuration(duration) {
        if (this.isActive) return;
        this.warmupDuration = duration;
    }
    onEnter() {
        const isPlayer = this.context.entity?.typeId === "minecraft:player";

        if (this.emptyHand) {
            if (isPlayer) {
                if (PlayerActions.selectEmptyHand(this.context) >= 0) {
                    return this.broadcastSignal("onComplete");
                }
                return this.broadcastSignal("onFailure");
            }
            // The custom AIP uses a virtual hotbar. AI Players represents an
            // empty hand with the default air item.
            this.item = new ItemStack("minecraft:air");
            this.emptyHand = false;
        }
        if (!this.item) return this.broadcastSignal("onComplete");

        // A simulated player is a real minecraft:player. Never fall back to
        // VirtualHotbarComponent for it: select a real inventory slot from its
        // native container instead of using a fake air item.
        if (isPlayer) {
            if (this.item.typeId === "minecraft:air") {
                if (PlayerActions.selectEmptyHand(this.context) >= 0) {
                    return this.broadcastSignal("onComplete");
                }
                return this.broadcastSignal("onFailure");
            }
            if (this.selectRealSlot()) return;
            return this.broadcastSignal("onFailure");
        }

        const hotbar = this.getVirtualHotbar();
        if (!hotbar?.updateSlotsWithBestItems) { return this.broadcastSignal("onFailure"); }
        hotbar.updateSlotsWithBestItems();
        let itemSlot = hotbar.findSlotByTypeId(this.item.typeId);
        if (itemSlot === null) {
            const finalSlot = InventoryData.MaxHotbarSlots - 1;
            hotbar.setSlot(finalSlot, this.item);
            itemSlot = finalSlot;
        }
        const selectedSlot = hotbar.getSelectedSlot() ?? itemSlot;
        if (this.shouldScroll) {
            this.slotQueue = hotbar.getShortestRoute(selectedSlot, itemSlot);
        }
        this.slotQueue.push(itemSlot);
        this.warmupDuration ?? (this.warmupDuration = SwapToItemProcedureData.DefaultWarmupDuration);
        this.holdDuration ?? (this.holdDuration = SwapToItemProcedureData.DefaultHoldDuration);
        this.isWarmingUp = true;
    }
    /** Find the item in the player inventory and select it. Returns true if handled. */
    selectRealSlot() {
        if (!this.context.entity || !this.item?.typeId) return false;
        // PlayerActions reads the native minecraft:inventory container and can
        // make hotbar room when the requested stack is in the main inventory.
        const slot = PlayerActions.selectItem(this.context, this.item.typeId);
        if (slot < 0) return false;
        this.broadcastSignal("onComplete");
        return true;
    }
    onExit(exitType) {
        if (exitType !== ExitType.Standard) return;
        this.warmupDuration = null;
        this.holdDuration = null;
        this.shouldScroll = true;
    }
    onActiveTick() {
        if (!this.isWarmingUp) return;
        if (this.activeTicks >= this.warmupDuration) {
            this.isWarmingUp = false;
            this.holdNextItem();
        }
    }
    holdNextItem() {
        const hotbar = this.getVirtualHotbar();
        const slot = this.slotQueue.shift();
        if (slot === undefined) return this.complete();
        hotbar.setSelectedSlot(slot);
        const equipItemStep = this.getSubstate(EquipItemStep);
        equipItemStep.setItem(hotbar.getSlot(slot));
        equipItemStep.setSlot(EquipmentSlot.Mainhand);
        const isFinalItem = this.slotQueue.length === 0;
        const duration = isFinalItem ? this.holdDuration : SwapToItemProcedureData.ScrollHoldDuration;
        equipItemStep.setHoldDuration(duration);
        this.setSubstate(equipItemStep);
    }
    onSubstateComplete() {
        if (this.slotQueue.length === 0) return this.complete();
        return this.holdNextItem();
    }
    onSubstateFailure(_state) {
                        this.broadcastSignal("onFailure");
    }
    complete() {
        this.setSubstate(null);
        this.broadcastSignal("onComplete");
    }
    getVirtualHotbar() {
        return this.context.entity.getMobComponent("VirtualHotbarComponent");
    }
    constructor(...args){
        super(...args);
        this.item = null;
        this.emptyHand = false;
        this.slotQueue = [];
        this.shouldScroll = true;
        this.holdDuration = null;
        this.warmupDuration = null;
        this.isWarmingUp = false;
    }
}
SwapToItemProcedure.definition = {
    identifier: "procedure:swap_to_item",
    priority: SwapToItemProcedureData.Priority,
    registry,
    initialState: null
};

