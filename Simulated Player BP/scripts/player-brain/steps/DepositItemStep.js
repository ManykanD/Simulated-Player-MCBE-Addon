import DepositItemStepData from "../../data/player-brain/steps/DepositItemStepData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { InventoryUtil } from "../../utils/InventoryUtil.js";
export class DepositItemStep extends Step {
    setEntitySlot(slot) {
        this.entitySlot = slot;
    }
    setChest(chest) {
        this.chest = chest;
    }
    setAmount(amount) {
        this.amount = amount;
    }
    onEnter() {
        if (!this.chest || this.chest.typeId !== "minecraft:chest") return this.broadcastSignal("onFailure");
    }
    onActiveTick() {
        if (this.activeTicks >= DepositItemStepData.Delay) this.deposit();
    }
    deposit() {
        if (!this.chest || this.chest.typeId !== "minecraft:chest") return this.broadcastSignal("onFailure");
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const success = virtualInventory.depositSlotToContainer(this.entitySlot, InventoryUtil.getContainer(this.chest), this.amount ?? undefined);
        this.broadcastSignal(success ? "onComplete" : "onFailure");
    }
    constructor(...args){
        super(...args);
        this.entitySlot = 0;
        this.chest = null;
        this.amount = null;
    }
}
DepositItemStep.definition = {
    identifier: "step:deposit_item",
    priority: DepositItemStepData.Priority
};
