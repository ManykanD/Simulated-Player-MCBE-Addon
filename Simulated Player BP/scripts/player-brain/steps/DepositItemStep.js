
function isChestOpen(chest) {
    try {
        const state = chest.permutation?.getState?.("open_bit");
        return state === true || state === 1;
    } catch {
        return false;
    }
}

import DepositItemStepData from "../../data/player-brain/steps/DepositItemStepData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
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
        if (this.activeTicks >= DepositItemStepData.Delay) this.deposit();
    }
    deposit() {
        if (!this.chest || this.chest.typeId !== "minecraft:chest") return this.broadcastSignal("onFailure");
        if (!isChestOpen(this.chest)) {
            console.warn("[Brain] chest is closed, not depositing");
            return this.broadcastSignal("onFailure");
        }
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

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkRlcG9zaXRJdGVtU3RlcC50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBCbG9jayB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5pbXBvcnQgRGVwb3NpdEl0ZW1TdGVwRGF0YSBmcm9tIFwiRGF0YS9CaWdCcmFpbi9TdGVwcy9EZXBvc2l0SXRlbVN0ZXBEYXRhXCI7XHJcbmltcG9ydCBWaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50IGZyb20gXCJJbnZlbnRvcnkvVmlydHVhbEludmVudG9yeUNvbXBvbmVudFwiO1xyXG5pbXBvcnQgQWJzdHJhY3RTdGF0ZSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9TdGF0ZXMvQWJzdHJhY3RTdGF0ZVwiO1xyXG5pbXBvcnQgdHlwZSB7IFN0YXRlRGVmaW5pdGlvbiB9IGZyb20gXCJTdGF0ZVNrZWxldG9uL1R5cGVzXCI7XHJcblxyXG5leHBvcnQgY2xhc3MgRGVwb3NpdEl0ZW1TdGVwIGV4dGVuZHMgQWJzdHJhY3RTdGF0ZSB7XHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IGRlZmluaXRpb246IFN0YXRlRGVmaW5pdGlvbiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInN0ZXA6ZGVwb3NpdF9pdGVtXCIsXHJcbiAgICAgICAgcHJpb3JpdHk6IERlcG9zaXRJdGVtU3RlcERhdGEuUHJpb3JpdHksXHJcbiAgICB9O1xyXG5cclxuICAgIHByaXZhdGUgZW50aXR5U2xvdDogbnVtYmVyID0gMDtcclxuICAgIHByaXZhdGUgY2hlc3Q6IEJsb2NrIHwgbnVsbCA9IG51bGw7XHJcbiAgICBwcml2YXRlIGFtb3VudDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XHJcblxyXG4gICAgcHVibGljIHNldEVudGl0eVNsb3Qoc2xvdDogbnVtYmVyKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5lbnRpdHlTbG90ID0gc2xvdDtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc2V0Q2hlc3QoY2hlc3Q6IEJsb2NrKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5jaGVzdCA9IGNoZXN0O1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzZXRBbW91bnQoYW1vdW50OiBudW1iZXIgfCBudWxsKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5hbW91bnQgPSBhbW91bnQ7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uRW50ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmNoZXN0IHx8IHRoaXMuY2hlc3QudHlwZUlkICE9PSBcIm1pbmVjcmFmdDpjaGVzdFwiKSByZXR1cm4gdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG92ZXJyaWRlIG9uQWN0aXZlVGljaygpOiB2b2lkIHtcclxuICAgICAgICBpZiAodGhpcy5hY3RpdmVUaWNrcyA+PSBEZXBvc2l0SXRlbVN0ZXBEYXRhLkRlbGF5KSB0aGlzLmRlcG9zaXQoKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIGRlcG9zaXQoKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmNoZXN0IHx8IHRoaXMuY2hlc3QudHlwZUlkICE9PSBcIm1pbmVjcmFmdDpjaGVzdFwiKSByZXR1cm4gdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcblxyXG4gICAgICAgIGNvbnN0IHZpcnR1YWxJbnZlbnRvcnkgPSBWaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50LmdldCh0aGlzLmNvbnRleHQuZW50aXR5KTtcclxuICAgICAgICBjb25zdCBzdWNjZXNzID0gdmlydHVhbEludmVudG9yeS5kZXBvc2l0U2xvdFRvQ29udGFpbmVyKFxyXG4gICAgICAgICAgICB0aGlzLmVudGl0eVNsb3QsXHJcbiAgICAgICAgICAgIEludmVudG9yeVV0aWwuZ2V0Q29udGFpbmVyKHRoaXMuY2hlc3QpLFxyXG4gICAgICAgICAgICB0aGlzLmFtb3VudCA/PyB1bmRlZmluZWRcclxuICAgICAgICApO1xyXG4gICAgICAgIHRoaXMuYnJvYWRjYXN0U2lnbmFsKHN1Y2Nlc3MgPyBcIm9uQ29tcGxldGVcIiA6IFwib25GYWlsdXJlXCIpO1xyXG4gICAgfVxyXG59XHJcbiJdLCJuYW1lcyI6WyJEZXBvc2l0SXRlbVN0ZXBEYXRhIiwiVmlydHVhbEludmVudG9yeUNvbXBvbmVudCIsIkFic3RyYWN0U3RhdGUiLCJEZXBvc2l0SXRlbVN0ZXAiLCJzZXRFbnRpdHlTbG90Iiwic2xvdCIsImVudGl0eVNsb3QiLCJzZXRDaGVzdCIsImNoZXN0Iiwic2V0QW1vdW50IiwiYW1vdW50Iiwib25FbnRlciIsInR5cGVJZCIsImJyb2FkY2FzdFNpZ25hbCIsIm9uQWN0aXZlVGljayIsImFjdGl2ZVRpY2tzIiwiRGVsYXkiLCJkZXBvc2l0IiwidmlydHVhbEludmVudG9yeSIsImdldCIsImNvbnRleHQiLCJlbnRpdHkiLCJzdWNjZXNzIiwiZGVwb3NpdFNsb3RUb0NvbnRhaW5lciIsIkludmVudG9yeVV0aWwiLCJnZXRDb250YWluZXIiLCJ1bmRlZmluZWQiLCJkZWZpbml0aW9uIiwiaWRlbnRpZmllciIsInByaW9yaXR5IiwiUHJpb3JpdHkiXSwibWFwcGluZ3MiOiJBQUNBLE9BQU9BLHlCQUF5QiwwQ0FBMEM7QUFDMUUsT0FBT0MsK0JBQStCLHNDQUFzQztBQUM1RSxPQUFPQyxtQkFBbUIscUNBQXFDO0FBRy9ELE9BQU8sTUFBTUMsd0JBQXdCRDtJQVUxQkUsY0FBY0MsSUFBWSxFQUFRO1FBQ3JDLElBQUksQ0FBQ0MsVUFBVSxHQUFHRDtJQUN0QjtJQUVPRSxTQUFTQyxLQUFZLEVBQVE7UUFDaEMsSUFBSSxDQUFDQSxLQUFLLEdBQUdBO0lBQ2pCO0lBRU9DLFVBQVVDLE1BQXFCLEVBQVE7UUFDMUMsSUFBSSxDQUFDQSxNQUFNLEdBQUdBO0lBQ2xCO0lBRVVDLFVBQWdCO1FBQ3RCLElBQUksQ0FBQyxJQUFJLENBQUNILEtBQUssSUFBSSxJQUFJLENBQUNBLEtBQUssQ0FBQ0ksTUFBTSxLQUFLLG1CQUFtQixPQUFPLElBQUksQ0FBQ0MsZUFBZSxDQUFDO0lBQzVGO0lBRW1CQyxlQUFxQjtRQUNwQyxJQUFJLElBQUksQ0FBQ0MsV0FBVyxJQUFJZixvQkFBb0JnQixLQUFLLEVBQUUsSUFBSSxDQUFDQyxPQUFPO0lBQ25FO0lBRVFBLFVBQWdCO1FBQ3BCLElBQUksQ0FBQyxJQUFJLENBQUNULEtBQUssSUFBSSxJQUFJLENBQUNBLEtBQUssQ0FBQ0ksTUFBTSxLQUFLLG1CQUFtQixPQUFPLElBQUksQ0FBQ0MsZUFBZSxDQUFDO1FBRXhGLE1BQU1LLG1CQUFtQmpCLDBCQUEwQmtCLEdBQUcsQ0FBQyxJQUFJLENBQUNDLE9BQU8sQ0FBQ0MsTUFBTTtRQUMxRSxNQUFNQyxVQUFVSixpQkFBaUJLLHNCQUFzQixDQUNuRCxJQUFJLENBQUNqQixVQUFVLEVBQ2ZrQixjQUFjQyxZQUFZLENBQUMsSUFBSSxDQUFDakIsS0FBSyxHQUNyQyxJQUFJLENBQUNFLE1BQU0sSUFBSWdCO1FBRW5CLElBQUksQ0FBQ2IsZUFBZSxDQUFDUyxVQUFVLGVBQWU7SUFDbEQ7OzthQWxDUWhCLGFBQXFCO2FBQ3JCRSxRQUFzQjthQUN0QkUsU0FBd0I7O0FBaUNwQztBQXpDYVAsZ0JBQ2N3QixhQUE4QjtJQUNqREMsWUFBWTtJQUNaQyxVQUFVN0Isb0JBQW9COEIsUUFBUTtBQUMxQyJ9