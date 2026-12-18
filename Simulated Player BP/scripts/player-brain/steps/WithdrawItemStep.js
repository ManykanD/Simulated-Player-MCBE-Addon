import WithdrawItemStepData from "../../data/player-brain/steps/WithdrawItemStepData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { InventoryUtil } from "../../utils/InventoryUtil.js";
export class WithdrawItemStep extends Step {
    setChestSlot(slot) {
        this.chestSlot = slot;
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
        if (this.activeTicks >= WithdrawItemStepData.Delay) this.withdraw();
    }
    withdraw() {
        if (!this.chest || this.chest.typeId !== "minecraft:chest") return this.broadcastSignal("onFailure");
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        const success = virtualInventory.withdrawFromContainerSlot(InventoryUtil.getContainer(this.chest), this.chestSlot, this.amount ?? undefined);
        this.broadcastSignal(success ? "onComplete" : "onFailure");
    }
    constructor(...args){
        super(...args);
        this.chestSlot = 0;
        this.chest = null;
        this.amount = null;
    }
}
WithdrawItemStep.definition = {
    identifier: "step:withdraw_item",
    priority: WithdrawItemStepData.Priority
};
