import ThrowItemStepData from "../../data/player-brain/steps/ThrowItemStepData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";

export class ThrowItemStep extends Step {
    setThrowSlot(slot) {
        this.throwSlot = slot;
    }

    setIsClutter(value) {
        this.isClutter = value;
    }

    onEnter() {
        if (this.throwSlot === -1) return this.broadcastSignal("onFailure");
    }

    onActiveTick() {
        if (this.activeTicks >= ThrowItemStepData.ThrowDelay) this.throwItem();
    }

    /**
     * SwapToItemProcedure has already selected the requested item. For a stack
     * in storage it may have moved that stack into a free hotbar slot, so using
     * the original throwSlot here would select the now-empty storage slot.
     */
    throwItem() {
        const entity = this.context.entity;
        const virtualInventory = VirtualInventoryComponent.get(entity);
        if (!entity || !virtualInventory) return this.broadcastSignal("onFailure");

        // The inventory cache can lag behind a successful SimulatedPlayer action.
        virtualInventory.refreshSlots?.();
        const selectedSlot = entity.selectedSlotIndex;
        if (!Number.isInteger(selectedSlot) || selectedSlot < 0) {
            return this.broadcastSignal("onFailure");
        }

        const item = virtualInventory.getSlot(selectedSlot);
        if (!item) return this.broadcastSignal("onFailure");
        const before = item.amount;

        let dropped = false;
        try {
            dropped = entity.dropSelectedItem?.() === true;
        } catch (error) {
            console.warn("[Brain] drop failed: " + error);
        }

        // Refresh before checking the result; getSlot() reads the cached array.
        virtualInventory.refreshSlots?.();
        const after = virtualInventory.getSlot(selectedSlot);
        if (dropped || !after || after.amount < before) {
            return this.broadcastSignal("onComplete");
        }
        return this.broadcastSignal("onFailure");
    }

    constructor(...args) {
        super(...args);
        this.throwSlot = -1;
        this.isClutter = false;
    }
}

ThrowItemStep.definition = {
    identifier: "step:throw_item",
    priority: ThrowItemStepData.Priority
};
