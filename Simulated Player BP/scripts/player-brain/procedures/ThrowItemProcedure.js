import { ItemStack } from "@minecraft/server";
import { ThrowItemStep } from "../steps/ThrowItemStep.js";
import ThrowItemProcedureData from "../../data/player-brain/procedures/ThrowItemProcedureData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
const registry = [
    SwapToItemProcedure,
    ThrowItemStep
];
export class ThrowItemProcedure extends Procedure {
    setSlot(slot) {
        this.throwSlot = slot;
    }
    setIsClutter(value) {
        this.isClutter = value;
    }
    onEnter() {
                if (this.throwSlot === -1) return this.broadcastSignal("onComplete");
        const swapToItem = this.getSubstate(SwapToItemProcedure);
        const item = VirtualInventoryComponent.get(this.context.entity).getSlot(this.throwSlot);
        swapToItem.setItem(item);
        this.setSubstate(swapToItem);
    }
    onExit() {
        this.throwSlot = -1;
        this.hasThrown = false;
        this.isClutter = false;
    }
    onSubstateComplete(state) {
        // Swapped to item to throw
        if (state.is(SwapToItemProcedure) && !this.hasThrown) {
            const throwItemStep = this.getSubstate(ThrowItemStep);
            throwItemStep.setThrowSlot(this.throwSlot);
            throwItemStep.setIsClutter(this.isClutter);
            this.setSubstate(throwItemStep);
        } else if (state.is(ThrowItemStep)) {
            this.hasThrown = true;
            // Re-enter SwapToItemProcedure to select the now-empty slot (shows air)
            const swapToItem = this.getSubstate(SwapToItemProcedure);
            swapToItem.setItem(new ItemStack("minecraft:air"));
            swapToItem.setShouldScroll(false);
            this.setSubstate(swapToItem);
        } else if (state.is(SwapToItemProcedure) && this.hasThrown) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
        }
    }
    onSubstateFailure(state) {
        // After the item is thrown, returning to an empty hand is cosmetic.
        // A full hotbar can block it; do not fail the whole declutter for that.
        if (state?.is?.(SwapToItemProcedure) && this.hasThrown) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
            return;
        }
        console.warn(`[Brain] throw_item substate failed: ${state?.identifier ?? "unknown"}`);
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.throwSlot = -1;
        this.hasThrown = false;
        this.isClutter = false;
    }
}
ThrowItemProcedure.definition = {
    identifier: "procedure:throw_item",
    priority: ThrowItemProcedureData.Priority,
    registry,
    initialState: null
};

