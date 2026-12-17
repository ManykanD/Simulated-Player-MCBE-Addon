
function isChestOpen(chest) {
    try {
        const state = chest.permutation?.getState?.("open_bit");
        return state === true || state === 1;
    } catch {
        return false;
    }
}

import WithdrawItemStepData from "../../data/player-brain/steps/WithdrawItemStepData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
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
        this.openChest();
    }
    /** Reach for the chest with the player's own use action before transferring. */
    openChest() {
        const bot = this.context.entity;
        if (!bot?.interactWithBlock || !this.chest?.location) return false;
        try {
            PlayerActions.aim(this.context, this.chest);
            bot.interactWithBlock({
                x: Math.floor(this.chest.location.x),
                y: Math.floor(this.chest.location.y),
                z: Math.floor(this.chest.location.z)
            });
            return true;
        } catch (error) {
            console.warn("[Brain] chest open failed: " + error);
            return false;
        }
    }
    onActiveTick() {
        if (this.activeTicks >= WithdrawItemStepData.Delay) this.withdraw();
    }
    withdraw() {
        if (!this.chest || this.chest.typeId !== "minecraft:chest") return this.broadcastSignal("onFailure");
        if (!isChestOpen(this.chest)) {
            console.warn("[Brain] chest is closed, not withdrawing");
            return this.broadcastSignal("onFailure");
        }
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

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIldpdGhkcmF3SXRlbVN0ZXAudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgQmxvY2sgfSBmcm9tIFwiQG1pbmVjcmFmdC9zZXJ2ZXJcIjtcclxuaW1wb3J0IFdpdGhkcmF3SXRlbVN0ZXBEYXRhIGZyb20gXCJEYXRhL0JpZ0JyYWluL1N0ZXBzL1dpdGhkcmF3SXRlbVN0ZXBEYXRhXCI7XHJcbmltcG9ydCBWaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50IGZyb20gXCJJbnZlbnRvcnkvVmlydHVhbEludmVudG9yeUNvbXBvbmVudFwiO1xyXG5pbXBvcnQgQWJzdHJhY3RTdGF0ZSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9TdGF0ZXMvQWJzdHJhY3RTdGF0ZVwiO1xyXG5pbXBvcnQgdHlwZSB7IFN0YXRlRGVmaW5pdGlvbiB9IGZyb20gXCJTdGF0ZVNrZWxldG9uL1R5cGVzXCI7XHJcblxyXG5leHBvcnQgY2xhc3MgV2l0aGRyYXdJdGVtU3RlcCBleHRlbmRzIEFic3RyYWN0U3RhdGUge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBTdGF0ZURlZmluaXRpb24gPSB7XHJcbiAgICAgICAgaWRlbnRpZmllcjogXCJzdGVwOndpdGhkcmF3X2l0ZW1cIixcclxuICAgICAgICBwcmlvcml0eTogV2l0aGRyYXdJdGVtU3RlcERhdGEuUHJpb3JpdHksXHJcbiAgICB9O1xyXG5cclxuICAgIHByaXZhdGUgY2hlc3RTbG90OiBudW1iZXIgPSAwO1xyXG4gICAgcHJpdmF0ZSBjaGVzdDogQmxvY2sgfCBudWxsID0gbnVsbDtcclxuICAgIHByaXZhdGUgYW1vdW50OiBudW1iZXIgfCBudWxsID0gbnVsbDtcclxuXHJcbiAgICBwdWJsaWMgc2V0Q2hlc3RTbG90KHNsb3Q6IG51bWJlcik6IHZvaWQge1xyXG4gICAgICAgIHRoaXMuY2hlc3RTbG90ID0gc2xvdDtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc2V0Q2hlc3QoY2hlc3Q6IEJsb2NrKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5jaGVzdCA9IGNoZXN0O1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzZXRBbW91bnQoYW1vdW50OiBudW1iZXIgfCBudWxsKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5hbW91bnQgPSBhbW91bnQ7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uRW50ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmNoZXN0IHx8IHRoaXMuY2hlc3QudHlwZUlkICE9PSBcIm1pbmVjcmFmdDpjaGVzdFwiKSByZXR1cm4gdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG92ZXJyaWRlIG9uQWN0aXZlVGljaygpOiB2b2lkIHtcclxuICAgICAgICBpZiAodGhpcy5hY3RpdmVUaWNrcyA+PSBXaXRoZHJhd0l0ZW1TdGVwRGF0YS5EZWxheSkgdGhpcy53aXRoZHJhdygpO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgd2l0aGRyYXcoKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmNoZXN0IHx8IHRoaXMuY2hlc3QudHlwZUlkICE9PSBcIm1pbmVjcmFmdDpjaGVzdFwiKSByZXR1cm4gdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcblxyXG4gICAgICAgIGNvbnN0IHZpcnR1YWxJbnZlbnRvcnkgPSBWaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50LmdldCh0aGlzLmNvbnRleHQuZW50aXR5KTtcclxuICAgICAgICBjb25zdCBzdWNjZXNzID0gdmlydHVhbEludmVudG9yeS53aXRoZHJhd0Zyb21Db250YWluZXJTbG90KFxyXG4gICAgICAgICAgICBJbnZlbnRvcnlVdGlsLmdldENvbnRhaW5lcih0aGlzLmNoZXN0KSxcclxuICAgICAgICAgICAgdGhpcy5jaGVzdFNsb3QsXHJcbiAgICAgICAgICAgIHRoaXMuYW1vdW50ID8/IHVuZGVmaW5lZFxyXG4gICAgICAgICk7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoc3VjY2VzcyA/IFwib25Db21wbGV0ZVwiIDogXCJvbkZhaWx1cmVcIik7XHJcbiAgICB9XHJcbn1cclxuIl0sIm5hbWVzIjpbIldpdGhkcmF3SXRlbVN0ZXBEYXRhIiwiVmlydHVhbEludmVudG9yeUNvbXBvbmVudCIsIkFic3RyYWN0U3RhdGUiLCJXaXRoZHJhd0l0ZW1TdGVwIiwic2V0Q2hlc3RTbG90Iiwic2xvdCIsImNoZXN0U2xvdCIsInNldENoZXN0IiwiY2hlc3QiLCJzZXRBbW91bnQiLCJhbW91bnQiLCJvbkVudGVyIiwidHlwZUlkIiwiYnJvYWRjYXN0U2lnbmFsIiwib25BY3RpdmVUaWNrIiwiYWN0aXZlVGlja3MiLCJEZWxheSIsIndpdGhkcmF3IiwidmlydHVhbEludmVudG9yeSIsImdldCIsImNvbnRleHQiLCJlbnRpdHkiLCJzdWNjZXNzIiwid2l0aGRyYXdGcm9tQ29udGFpbmVyU2xvdCIsIkludmVudG9yeVV0aWwiLCJnZXRDb250YWluZXIiLCJ1bmRlZmluZWQiLCJkZWZpbml0aW9uIiwiaWRlbnRpZmllciIsInByaW9yaXR5IiwiUHJpb3JpdHkiXSwibWFwcGluZ3MiOiJBQUNBLE9BQU9BLDBCQUEwQiwyQ0FBMkM7QUFDNUUsT0FBT0MsK0JBQStCLHNDQUFzQztBQUM1RSxPQUFPQyxtQkFBbUIscUNBQXFDO0FBRy9ELE9BQU8sTUFBTUMseUJBQXlCRDtJQVUzQkUsYUFBYUMsSUFBWSxFQUFRO1FBQ3BDLElBQUksQ0FBQ0MsU0FBUyxHQUFHRDtJQUNyQjtJQUVPRSxTQUFTQyxLQUFZLEVBQVE7UUFDaEMsSUFBSSxDQUFDQSxLQUFLLEdBQUdBO0lBQ2pCO0lBRU9DLFVBQVVDLE1BQXFCLEVBQVE7UUFDMUMsSUFBSSxDQUFDQSxNQUFNLEdBQUdBO0lBQ2xCO0lBRVVDLFVBQWdCO1FBQ3RCLElBQUksQ0FBQyxJQUFJLENBQUNILEtBQUssSUFBSSxJQUFJLENBQUNBLEtBQUssQ0FBQ0ksTUFBTSxLQUFLLG1CQUFtQixPQUFPLElBQUksQ0FBQ0MsZUFBZSxDQUFDO0lBQzVGO0lBRW1CQyxlQUFxQjtRQUNwQyxJQUFJLElBQUksQ0FBQ0MsV0FBVyxJQUFJZixxQkFBcUJnQixLQUFLLEVBQUUsSUFBSSxDQUFDQyxRQUFRO0lBQ3JFO0lBRVFBLFdBQWlCO1FBQ3JCLElBQUksQ0FBQyxJQUFJLENBQUNULEtBQUssSUFBSSxJQUFJLENBQUNBLEtBQUssQ0FBQ0ksTUFBTSxLQUFLLG1CQUFtQixPQUFPLElBQUksQ0FBQ0MsZUFBZSxDQUFDO1FBRXhGLE1BQU1LLG1CQUFtQmpCLDBCQUEwQmtCLEdBQUcsQ0FBQyxJQUFJLENBQUNDLE9BQU8sQ0FBQ0MsTUFBTTtRQUMxRSxNQUFNQyxVQUFVSixpQkFBaUJLLHlCQUF5QixDQUN0REMsY0FBY0MsWUFBWSxDQUFDLElBQUksQ0FBQ2pCLEtBQUssR0FDckMsSUFBSSxDQUFDRixTQUFTLEVBQ2QsSUFBSSxDQUFDSSxNQUFNLElBQUlnQjtRQUVuQixJQUFJLENBQUNiLGVBQWUsQ0FBQ1MsVUFBVSxlQUFlO0lBQ2xEOzs7YUFsQ1FoQixZQUFvQjthQUNwQkUsUUFBc0I7YUFDdEJFLFNBQXdCOztBQWlDcEM7QUF6Q2FQLGlCQUNjd0IsYUFBOEI7SUFDakRDLFlBQVk7SUFDWkMsVUFBVTdCLHFCQUFxQjhCLFFBQVE7QUFDM0MifQ==