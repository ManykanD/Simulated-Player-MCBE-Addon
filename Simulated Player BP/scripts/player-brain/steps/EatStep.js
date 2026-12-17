import { EntityComponentTypes, ItemStack, system } from "@minecraft/server";
import { HealthVar } from "../context/HealthVar.js";
import { HungerVar } from "../context/HungerVar.js";
import { LocationVar } from "../context/LocationVar.js";
import EatStepData from "../../data/player-brain/steps/EatStepData.js";
import { InventoryData } from "../../data/InventoryData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { ExitType } from "../../state-skeleton/Types.js";
export class EatStep extends Step {
    setFoodItem(item) {
        this.currentFoodItem = item;
    }
    onEnter() {
        this.playEatingSound();
        this.triggerEatingAnimation();
    }
    playEatingSound() {
        // The player's own eat action plays the eating sound; a world sound on
        // top of it just doubles up.
    }
    playBurpSound() {
        // Same for the burp once the item is finished.
    }
    triggerEatingAnimation() {
        // AI Players sets gm1_sky:is_using_item to "eating" and an animation
        // controller plays the clip. A simulated player is a player, so it
        // cannot take that property. Starting the item use is the same pose.
        const bot = this.context.entity ?? this.context.controller;
        const stack = this.currentFoodItem;
        try { bot?.useItem?.(stack); } catch {}
    }
    onExit(exitType) {
        if (this.eatSoundRunner !== null) {
            system.clearRun(this.eatSoundRunner);
            this.eatSoundRunner = null;
        }
        try { (this.context.entity ?? this.context.controller)?.stopUsingItem?.(); } catch {}
        if (exitType !== ExitType.Standard) return;
    }
    onActiveTick() {
        if (this.activeTicks < EatStepData.Duration) return;
        this.completeEating();
    }
    completeEating() {
        this.consumeFood();
        this.playBurpSound();
        this.broadcastSignal("onComplete");
    }
    consumeFood() {
        if (!this.currentFoodItem) return;
        // eatItem is an SPlayer-controller helper, not a native Entity method.
        // Try it explicitly; when no controller is attached, use the virtual
        // inventory fallback instead of returning early without consuming food.
        if (this.eatAsPlayer()) {
            this.refreshVitals();
            return;
        }
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);
        if (virtualInventory) {
            virtualInventory.removeItem(new ItemStack(this.currentFoodItem.typeId, 1));
        }
        const healingAmount = InventoryData.FoodPriority[this.currentFoodItem.typeId] ?? 0;
        const healthComponent = this.context.entity?.getComponent?.(EntityComponentTypes.Health);
        if (healthComponent && healingAmount > 0) {
            const newHealth = Math.min(healthComponent.currentValue + healingAmount, healthComponent.effectiveMax);
            healthComponent.setCurrentValue(newHealth);
        }
        this.refreshVitals();
    }
    /** Refresh the cached health and hunger so the routine does not decide again from stale values. */
    refreshVitals() {
        this.context.forceUpdateVariableCacheById(HealthVar.identifier);
        this.context.forceUpdateVariableCacheById(HungerVar.identifier);
    }
    /** Eat through the simulated player, removing one item from the pack. */
    eatAsPlayer() {
        const controller = this.context.controller;
        const stack = this.currentFoodItem;
        if (!controller?.eatItem || !stack?.typeId) return false;
        try {
            return controller.eatItem(stack) === true;
        } catch (error) {
            console.warn(`[EatStep] simulated-player food consumption failed: ${error}`);
            return false;
        }
    }

    constructor(...args){
        super(...args);
        this.eatSoundEffectDuration = 4;
        this.eatSoundRunner = null;
        this.currentFoodItem = null;
    }
}
EatStep.definition = {
    identifier: "step:eat",
    priority: EatStepData.Priority
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkVhdFN0ZXAudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRW50aXR5Q29tcG9uZW50VHlwZXMsIEl0ZW1TdGFjaywgc3lzdGVtIH0gZnJvbSBcIkBtaW5lY3JhZnQvc2VydmVyXCI7XHJcbmltcG9ydCB7IEhlYWx0aFZhciB9IGZyb20gXCJCaWdCcmFpbi9Db250ZXh0L0hlYWx0aFZhclwiO1xyXG5pbXBvcnQgeyBMb2NhdGlvblZhciB9IGZyb20gXCJCaWdCcmFpbi9Db250ZXh0L0xvY2F0aW9uVmFyXCI7XHJcbmltcG9ydCBFYXRTdGVwRGF0YSBmcm9tIFwiRGF0YS9CaWdCcmFpbi9TdGVwcy9FYXRTdGVwRGF0YVwiO1xyXG5pbXBvcnQgeyBJbnZlbnRvcnlEYXRhIH0gZnJvbSBcIkRhdGEvSW52ZW50b3J5RGF0YVwiO1xyXG5pbXBvcnQgVmlydHVhbEludmVudG9yeUNvbXBvbmVudCBmcm9tIFwiSW52ZW50b3J5L1ZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnRcIjtcclxuaW1wb3J0IEFic3RyYWN0U3RhdGUgZnJvbSBcIlN0YXRlU2tlbGV0b24vU3RhdGVzL0Fic3RyYWN0U3RhdGVcIjtcclxuaW1wb3J0IHsgRXhpdFR5cGUsIFN0YXRlRGVmaW5pdGlvbiB9IGZyb20gXCJTdGF0ZVNrZWxldG9uL1R5cGVzXCI7XHJcblxyXG5leHBvcnQgY2xhc3MgRWF0U3RlcCBleHRlbmRzIEFic3RyYWN0U3RhdGUge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBTdGF0ZURlZmluaXRpb24gPSB7XHJcbiAgICAgICAgaWRlbnRpZmllcjogXCJzdGVwOmVhdFwiLFxyXG4gICAgICAgIHByaW9yaXR5OiBFYXRTdGVwRGF0YS5Qcmlvcml0eSxcclxuICAgIH07XHJcblxyXG4gICAgcHJpdmF0ZSByZWFkb25seSBlYXRTb3VuZEVmZmVjdER1cmF0aW9uID0gNDtcclxuICAgIHByaXZhdGUgZWF0U291bmRSdW5uZXI6IG51bWJlciB8IG51bGwgPSBudWxsO1xyXG4gICAgcHJpdmF0ZSBjdXJyZW50Rm9vZEl0ZW06IEl0ZW1TdGFjayB8IG51bGwgPSBudWxsO1xyXG5cclxuICAgIHB1YmxpYyBzZXRGb29kSXRlbShpdGVtOiBJdGVtU3RhY2spOiB2b2lkIHtcclxuICAgICAgICB0aGlzLmN1cnJlbnRGb29kSXRlbSA9IGl0ZW07XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG92ZXJyaWRlIG9uRW50ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5wbGF5RWF0aW5nU291bmQoKTtcclxuICAgICAgICB0aGlzLnRyaWdnZXJFYXRpbmdBbmltYXRpb24oKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHBsYXlFYXRpbmdTb3VuZCgpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBkaW1lbnNpb24gPSB0aGlzLmNvbnRleHQuZW50aXR5LmRpbWVuc2lvbjtcclxuICAgICAgICBjb25zdCBsb2NhdGlvbiA9IHRoaXMuY29udGV4dC5nZXRWYWx1ZShMb2NhdGlvblZhcik7XHJcbiAgICAgICAgdGhpcy5lYXRTb3VuZFJ1bm5lciA9IHN5c3RlbS5ydW5JbnRlcnZhbCgoKSA9PiB7XHJcbiAgICAgICAgICAgIGRpbWVuc2lvbi5wbGF5U291bmQoXCJyYW5kb20uZWF0XCIsIGxvY2F0aW9uKTtcclxuICAgICAgICB9LCB0aGlzLmVhdFNvdW5kRWZmZWN0RHVyYXRpb24pO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgcGxheUJ1cnBTb3VuZCgpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBkaW1lbnNpb24gPSB0aGlzLmNvbnRleHQuZW50aXR5LmRpbWVuc2lvbjtcclxuICAgICAgICBjb25zdCBsb2NhdGlvbiA9IHRoaXMuY29udGV4dC5nZXRWYWx1ZShMb2NhdGlvblZhcik7XHJcbiAgICAgICAgZGltZW5zaW9uLnBsYXlTb3VuZChcInJhbmRvbS5idXJwXCIsIGxvY2F0aW9uKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHRyaWdnZXJFYXRpbmdBbmltYXRpb24oKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5jb250ZXh0LmVudGl0eS5zZXRQcm9wZXJ0eShcImdtMV9za3k6aXNfdXNpbmdfaXRlbVwiLCBcImVhdGluZ1wiKTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25FeGl0KGV4aXRUeXBlOiBFeGl0VHlwZSk6IHZvaWQge1xyXG4gICAgICAgIGlmICh0aGlzLmVhdFNvdW5kUnVubmVyICE9PSBudWxsKSB7XHJcbiAgICAgICAgICAgIHN5c3RlbS5jbGVhclJ1bih0aGlzLmVhdFNvdW5kUnVubmVyKTtcclxuICAgICAgICAgICAgdGhpcy5lYXRTb3VuZFJ1bm5lciA9IG51bGw7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBpZiAoZXhpdFR5cGUgIT09IEV4aXRUeXBlLlN0YW5kYXJkKSByZXR1cm47XHJcblxyXG4gICAgICAgIHRoaXMuY29udGV4dC5lbnRpdHkuc2V0UHJvcGVydHkoXCJnbTFfc2t5OmlzX3VzaW5nX2l0ZW1cIiwgXCJpZGxlXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHByb3RlY3RlZCBvdmVycmlkZSBvbkFjdGl2ZVRpY2soKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHRoaXMuYWN0aXZlVGlja3MgPCBFYXRTdGVwRGF0YS5EdXJhdGlvbikgcmV0dXJuO1xyXG5cclxuICAgICAgICB0aGlzLmNvbXBsZXRlRWF0aW5nKCk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBjb21wbGV0ZUVhdGluZygpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLmNvbnN1bWVGb29kKCk7XHJcbiAgICAgICAgdGhpcy5wbGF5QnVycFNvdW5kKCk7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkNvbXBsZXRlXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgY29uc3VtZUZvb2QoKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmN1cnJlbnRGb29kSXRlbSkgcmV0dXJuO1xyXG5cclxuICAgICAgICBjb25zdCB2aXJ0dWFsSW52ZW50b3J5ID0gVmlydHVhbEludmVudG9yeUNvbXBvbmVudC5nZXQodGhpcy5jb250ZXh0LmVudGl0eSk7XHJcbiAgICAgICAgdmlydHVhbEludmVudG9yeS5yZW1vdmVJdGVtKG5ldyBJdGVtU3RhY2sodGhpcy5jdXJyZW50Rm9vZEl0ZW0udHlwZUlkLCAxKSk7XHJcblxyXG4gICAgICAgIGNvbnN0IGhlYWxpbmdBbW91bnQgPSBJbnZlbnRvcnlEYXRhLkZvb2RQcmlvcml0eVt0aGlzLmN1cnJlbnRGb29kSXRlbS50eXBlSWQgYXMga2V5b2YgdHlwZW9mIEludmVudG9yeURhdGEuRm9vZFByaW9yaXR5XSA/PyAwO1xyXG4gICAgICAgIGNvbnN0IGhlYWx0aENvbXBvbmVudCA9IHRoaXMuY29udGV4dC5lbnRpdHkuZ2V0Q29tcG9uZW50KEVudGl0eUNvbXBvbmVudFR5cGVzLkhlYWx0aCk7XHJcbiAgICAgICAgaWYgKGhlYWx0aENvbXBvbmVudCkge1xyXG4gICAgICAgICAgICBjb25zdCBuZXdIZWFsdGggPSBNYXRoLm1pbihoZWFsdGhDb21wb25lbnQuY3VycmVudFZhbHVlICsgaGVhbGluZ0Ftb3VudCwgaGVhbHRoQ29tcG9uZW50LmVmZmVjdGl2ZU1heCk7XHJcbiAgICAgICAgICAgIGhlYWx0aENvbXBvbmVudC5zZXRDdXJyZW50VmFsdWUobmV3SGVhbHRoKTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHRoaXMuY29udGV4dC5mb3JjZVVwZGF0ZVZhcmlhYmxlQ2FjaGVCeUlkKEhlYWx0aFZhci5pZGVudGlmaWVyKTtcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsiRW50aXR5Q29tcG9uZW50VHlwZXMiLCJJdGVtU3RhY2siLCJzeXN0ZW0iLCJIZWFsdGhWYXIiLCJMb2NhdGlvblZhciIsIkVhdFN0ZXBEYXRhIiwiSW52ZW50b3J5RGF0YSIsIlZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQiLCJBYnN0cmFjdFN0YXRlIiwiRXhpdFR5cGUiLCJFYXRTdGVwIiwic2V0Rm9vZEl0ZW0iLCJpdGVtIiwiY3VycmVudEZvb2RJdGVtIiwib25FbnRlciIsInBsYXlFYXRpbmdTb3VuZCIsInRyaWdnZXJFYXRpbmdBbmltYXRpb24iLCJkaW1lbnNpb24iLCJjb250ZXh0IiwiZW50aXR5IiwibG9jYXRpb24iLCJnZXRWYWx1ZSIsImVhdFNvdW5kUnVubmVyIiwicnVuSW50ZXJ2YWwiLCJwbGF5U291bmQiLCJlYXRTb3VuZEVmZmVjdER1cmF0aW9uIiwicGxheUJ1cnBTb3VuZCIsInNldFByb3BlcnR5Iiwib25FeGl0IiwiZXhpdFR5cGUiLCJjbGVhclJ1biIsIlN0YW5kYXJkIiwib25BY3RpdmVUaWNrIiwiYWN0aXZlVGlja3MiLCJEdXJhdGlvbiIsImNvbXBsZXRlRWF0aW5nIiwiY29uc3VtZUZvb2QiLCJicm9hZGNhc3RTaWduYWwiLCJ2aXJ0dWFsSW52ZW50b3J5IiwiZ2V0IiwicmVtb3ZlSXRlbSIsInR5cGVJZCIsImhlYWxpbmdBbW91bnQiLCJGb29kUHJpb3JpdHkiLCJoZWFsdGhDb21wb25lbnQiLCJnZXRDb21wb25lbnQiLCJIZWFsdGgiLCJuZXdIZWFsdGgiLCJNYXRoIiwibWluIiwiY3VycmVudFZhbHVlIiwiZWZmZWN0aXZlTWF4Iiwic2V0Q3VycmVudFZhbHVlIiwiZm9yY2VVcGRhdGVWYXJpYWJsZUNhY2hlQnlJZCIsImlkZW50aWZpZXIiLCJkZWZpbml0aW9uIiwicHJpb3JpdHkiLCJQcmlvcml0eSJdLCJtYXBwaW5ncyI6IkFBQUEsU0FBU0Esb0JBQW9CLEVBQUVDLFNBQVMsRUFBRUMsTUFBTSxRQUFRLG9CQUFvQjtBQUM1RSxTQUFTQyxTQUFTLFFBQVEsNkJBQTZCO0FBQ3ZELFNBQVNDLFdBQVcsUUFBUSwrQkFBK0I7QUFDM0QsT0FBT0MsaUJBQWlCLGtDQUFrQztBQUMxRCxTQUFTQyxhQUFhLFFBQVEscUJBQXFCO0FBQ25ELE9BQU9DLCtCQUErQixzQ0FBc0M7QUFDNUUsT0FBT0MsbUJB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