import { ItemStack } from "@minecraft/server";
import { HealthVar } from "../../context/HealthVar.js";
import { HungerVar } from "../../context/HungerVar.js";
import { SwapToItemProcedure } from "../../procedures/SwapToItemProcedure.js";
import { EatStep } from "../../steps/EatStep.js";
import EatRoutineData from "../../../data/player-brain/routines/EatRoutineData.js";
import { InventoryData } from "../../../data/InventoryData.js";
import InventoryHelper from "../../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../../inventory/VirtualInventoryComponent.js";
import { Routine } from "../../Routine.js";
const registry = [
    SwapToItemProcedure,
    EatStep
];
export class EatRoutine extends Routine {
    computeScore() {
        const hasFoodInInventory = InventoryHelper.hasFoodInInventory(this.context.entity);
        if (!hasFoodInInventory) return 0;
        // Eating is driven by the hunger bar, not by damage: a full bar never eats,
        // and a hurt bot only eats while its hunger is too low to regenerate health.
        const hunger = this.context.getValue(HungerVar);
        const health = this.context.getValue(HealthVar);
        const isHurt = health.currentHealth < health.maxHealth;
        const wantsFood = hunger <= EatRoutineData.EatBelowHunger
            || (this.isActive && hunger < EatRoutineData.EatUntilHunger)
            || (isHurt && hunger < EatRoutineData.RegenHunger);
        if (!wantsFood) return 0;
        // Only win the selection if there is something this routine is willing to eat
        // (it saves golden apples and similar unless starving).
        return this.chooseBestFood() ? EatRoutineData.BaseScore : 0;
    }
    onEnter() {
        this.startEatingFood();
    }
    startEatingFood() {
        const food = this.chooseBestFood();
        if (!food) return;
        this.currentFoodItem = food;
        this.hasEaten = false;
        const swapToItemProcedure = this.getSubstate(SwapToItemProcedure);
        swapToItemProcedure.setItem(food);
        swapToItemProcedure.setShouldScroll(true);
        swapToItemProcedure.setWarmupDuration(0);
        swapToItemProcedure.setHoldDuration(EatRoutineData.HoldFoodDuration);
        this.setSubstate(swapToItemProcedure);
    }
    /**
     * Pick food by how much hunger it restores, not by how much damage was taken.
     * The best food is the one with the most nutrition that does not overshoot the
     * missing hunger; if everything overshoots, the smallest food is used.
     */
    chooseBestFood() {
        const hunger = this.context.getValue(HungerVar);
        const missingHunger = EatRoutineData.MaxHunger - hunger;
        const isStarving = hunger <= EatRoutineData.StarvingHunger;
        const virtualInventory = VirtualInventoryComponent.get(this.context.entity);

        const normal = [];
        const avoided = [];
        for (const foodId of Object.keys(InventoryData.FoodPriority)) {
            const stack = virtualInventory.findItemType(foodId);
            if (stack === undefined || stack === null) continue;
            const nutrition = stack.getComponent?.("minecraft:food")?.nutrition;
            if (!Number.isFinite(nutrition) || nutrition <= 0) continue;
            (EatRoutineData.AvoidFoods.has(foodId) ? avoided : normal).push({ stack, nutrition });
        }

        let candidates = normal;
        if (candidates.length === 0 && isStarving) candidates = avoided;
        if (candidates.length === 0) return null;

        const fits = candidates.filter((c) => c.nutrition <= missingHunger);
        if (fits.length > 0) return fits.reduce((best, c) => (c.nutrition > best.nutrition ? c : best)).stack;
        return candidates.reduce((best, c) => (c.nutrition < best.nutrition ? c : best)).stack;
    }
    onSubstateComplete(state) {
        if (state.is(SwapToItemProcedure)) {
            if (this.hasEaten) {
                this.currentFoodItem = null;
                this.currentHungerScore = 0;
                return;
            }
            const eatStep = this.getSubstate(EatStep);
            eatStep.setFoodItem(this.currentFoodItem);
            this.setSubstate(eatStep);
        } else if (state.is(EatStep)) {
            this.hasEaten = true;
            if (!this.trySwapToAir()) {
                this.currentFoodItem = null;
                this.currentHungerScore = 0;
            }
        }
    }
    onSubstateFailure(_state) {
        this.currentFoodItem = null;
        this.currentHungerScore = 0;
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }
    trySwapToAir() {
        if (!this.currentFoodItem) return false;
        if (this.currentFoodItem.amount > 1) return false;
        const swapToItemProcedure = this.getSubstate(SwapToItemProcedure);
        swapToItemProcedure.setItem(new ItemStack("minecraft:air"));
        swapToItemProcedure.setShouldScroll(false);
        swapToItemProcedure.setWarmupDuration(0);
        swapToItemProcedure.setHoldDuration(0);
        this.setSubstate(swapToItemProcedure);
        return true;
    }
    onActiveTick() {
        //Keep eating food until the routine score is 0
        if (this.currentFoodItem === null) this.startEatingFood();
    }
    constructor(...args){
        super(...args);
        this.currentHungerScore = 0;
        this.currentFoodItem = null;
        this.hasEaten = false;
    }
}
EatRoutine.definition = {
    identifier: "routine:eat",
    priority: EatRoutineData.Priority,
    registry: registry,
    initialState: null
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkVhdFJvdXRpbmUudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgSXRlbVN0YWNrIH0gZnJvbSBcIkBtaW5lY3JhZnQvc2VydmVyXCI7XHJcbmltcG9ydCB7IEhlYWx0aFZhciB9IGZyb20gXCJCaWdCcmFpbi9Db250ZXh0L0hlYWx0aFZhclwiO1xyXG5pbXBvcnQgeyBTd2FwVG9JdGVtUHJvY2VkdXJlIH0gZnJvbSBcIkJpZ0JyYWluL1Byb2NlZHVyZXMvU3dhcFRvSXRlbVByb2NlZHVyZVwiO1xyXG5pbXBvcnQgeyBFYXRTdGVwIH0gZnJvbSBcIkJpZ0JyYWluL1N0ZXBzL0VhdFN0ZXBcIjtcclxuaW1wb3J0IEVhdFJvdXRpbmVEYXRhIGZyb20gXCJEYXRhL0JpZ0JyYWluL1JvdXRpbmVzL0VhdFJvdXRpbmVEYXRhXCI7XHJcbmltcG9ydCB7IEludmVudG9yeURhdGEgfSBmcm9tIFwiRGF0YS9JbnZlbnRvcnlEYXRhXCI7XHJcbmltcG9ydCBJbnZlbnRvcnlIZWxwZXIgZnJvbSBcIkludmVudG9yeS9JbnZlbnRvcnlIZWxwZXJcIjtcclxuaW1wb3J0IFZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQgZnJvbSBcIkludmVudG9yeS9WaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50XCI7XHJcbmltcG9ydCBBYnN0cmFjdFN0YXRlIGZyb20gXCJTdGF0ZVNrZWxldG9uL1N0YXRlcy9BYnN0cmFjdFN0YXRlXCI7XHJcbmltcG9ydCBDb21wb3NpdGVTdGF0ZSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9TdGF0ZXMvQ29tcG9zaXRlU3RhdGVcIjtcclxuaW1wb3J0IHR5cGUgeyBDb21wb3NpdGVTdGF0ZURlZmluaXRpb24gfSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9UeXBlc1wiO1xyXG5cclxuY29uc3QgcmVnaXN0cnkgPSBbU3dhcFRvSXRlbVByb2NlZHVyZSwgRWF0U3RlcF0gYXMgY29uc3Q7XHJcblxyXG5leHBvcnQgY2xhc3MgRWF0Um91dGluZSBleHRlbmRzIENvbXBvc2l0ZVN0YXRlPHR5cGVvZiByZWdpc3RyeT4ge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBDb21wb3NpdGVTdGF0ZURlZmluaXRpb248dHlwZW9mIHJlZ2lzdHJ5PiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInJvdXRpbmU6ZWF0XCIsXHJcbiAgICAgICAgcHJpb3JpdHk6IEVhdFJvdXRpbmVEYXRhLlByaW9yaXR5LFxyXG4gICAgICAgIHJlZ2lzdHJ5OiByZWdpc3RyeSxcclxuICAgICAgICBpbml0aWFsU3RhdGU6IG51bGwsXHJcbiAgICB9O1xyXG5cclxuICAgIHByaXZhdGUgY3VycmVudEh1bmdlclNjb3JlID0gMDtcclxuICAgIHByaXZhdGUgY3VycmVudEZvb2RJdGVtOiBJdGVtU3RhY2sgfCBudWxsID0gbnVsbDtcclxuICAgIHByaXZhdGUgaGFzRWF0ZW46IGJvb2xlYW4gPSBmYWxzZTtcclxuXHJcbiAgICBwdWJsaWMgb3ZlcnJpZGUgY29tcHV0ZVNjb3JlKCk6IG51bWJlciB7XHJcbiAgICAgICAgY29uc3QgaGFzRm9vZEluSW52ZW50b3J5ID0gSW52ZW50b3J5SGVscGVyLmhhc0Zvb2RJbkludmVudG9yeSh0aGlzLmNvbnRleHQuZW50aXR5KTtcclxuICAgICAgICBpZiAoIWhhc0Zvb2RJbkludmVudG9yeSkgcmV0dXJuIDA7XHJcblxyXG4gICAgICAgIGNvbnN0IGhlYWx0aENvbnRleHQgPSB0aGlzLmNvbnRleHQuZ2V0VmFsdWUoSGVhbHRoVmFyKTtcclxuICAgICAgICBpZiAoaGVhbHRoQ29udGV4dC5jdXJyZW50SGVhbHRoIDwgaGVhbHRoQ29udGV4dC5tYXhIZWFsdGgpIHJldHVybiBFYXRSb3V0aW5lRGF0YS5CYXNlU2NvcmU7XHJcblxyXG4gICAgICAgIGlmICh0aGlzLmN1cnJlbnRIdW5nZXJTY29yZSA+PSAxKSByZXR1cm4gRWF0Um91dGluZURhdGEuQmFzZVNjb3JlO1xyXG5cclxuICAgICAgICByZXR1cm4gMDtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25JbmFjdGl2ZVRpY2soKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5jdXJyZW50SHVuZ2VyU2NvcmUgKz0gRWF0Um91dGluZURhdGEuSHVuZ2VyU2NvcmVJbmNyZWFzZVBlclRpY2s7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uRW50ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5zdGFydEVhdGluZ0Zvb2QoKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHN0YXJ0RWF0aW5nRm9vZCgpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBmb29kID0gdGhpcy5jaG9vc2VCZXN0Rm9vZCgpO1xyXG4gICAgICAgIGlmICghZm9vZCkgcmV0dXJuO1xyXG5cclxuICAgICAgICB0aGlzLmN1cnJlbnRGb29kSXRlbSA9IGZvb2Q7XHJcbiAgICAgICAgdGhpcy5oYXNFYXRlbiA9IGZhbHNlO1xyXG5cclxuICAgICAgICBjb25zdCBzd2FwVG9JdGVtUHJvY2VkdXJlID0gdGhpcy5nZXRTdWJzdGF0ZShTd2FwVG9JdGVtUHJvY2VkdXJlKTtcclxuICAgICAgICBzd2FwVG9JdGVtUHJvY2VkdXJlLnNldEl0ZW0oZm9vZCk7XHJcbiAgICAgICAgc3dhcFRvSXRlbVByb2NlZHVyZS5zZXRTaG91bGRTY3JvbGwodHJ1ZSk7XHJcbiAgICAgICAgc3dhcFRvSXRlbVByb2NlZHVyZS5zZXRXYXJtdXBEdXJhdGlvbigwKTtcclxuICAgICAgICBzd2FwVG9JdGVtUHJvY2VkdXJlLnNldEhvbGREdXJhdGlvbihFYXRSb3V0aW5lRGF0YS5Ib2xkRm9vZER1cmF0aW9uKTtcclxuICAgICAgICB0aGlzLnNldFN1YnN0YXRlKHN3YXBUb0l0ZW1Qcm9jZWR1cmUpO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgY2hvb3NlQmVzdEZvb2QoKTogSXRlbVN0YWNrIHwgbnVsbCB7XHJcbiAgICAgICAgY29uc3QgaGVhbHRoQ29udGV4dCA9IHRoaXMuY29udGV4dC5nZXRWYWx1ZShIZWFsdGhWYXIpO1xyXG4gICAgICAgIGNvbnN0IGVudGl0eSA9IHRoaXMuY29udGV4dC5lbnRpdHk7XHJcbiAgICAgICAgY29uc3QgZm9vZFByaW9yaXRpZXMgPSBPYmplY3QuZW50cmllcyhJbnZlbnRvcnlEYXRhLkZvb2RQcmlvcml0eSk7XHJcbiAgICAgICAgY29uc3QgdmlydHVhbEludmVudG9yeSA9IFZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQuZ2V0KHRoaXMuY29udGV4dC5lbnRpdHkpO1xyXG5cclxuICAgICAgICBpZiAoaGVhbHRoQ29udGV4dC5jdXJyZW50SGVhbHRoID09PSBoZWFsdGhDb250ZXh0Lm1heEhlYWx0aCkge1xyXG4gICAgICAgICAgICByZXR1cm4gSW52ZW50b3J5SGVscGVyLmdldEJlc3RBdmFpbGFibGVGb29kKGVudGl0eSk7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBjb25zdCBtaXNzaW5nSGVhbHRoID0gaGVhbHRoQ29udGV4dC5tYXhIZWFsdGggLSBoZWFsdGhDb250ZXh0LmN1cnJlbnRIZWFsdGg7XHJcbiAgICAgICAgZm9yIChjb25zdCBbZm9vZElkLCBmb29kSGVhbGluZ0Ftb3VudF0gb2YgZm9vZFByaW9yaXRpZXMpIHtcclxuICAgICAgICAgICAgLy9Eb24ndCBjb25zdW1lIGJldHRlciBmb29kIHRoYW4gbmVjZXNzYXJ5XHJcbiAgICAgICAgICAgIGlmIChmb29kSGVhbGluZ0Ftb3VudCA+IG1pc3NpbmdIZWFsdGgpIGNvbnRpbnVlO1xyXG5cclxuICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gdmlydHVhbEludmVudG9yeS5maW5kSXRlbVR5cGUoZm9vZElkKTtcclxuICAgICAgICAgICAgaWYgKHJlc3VsdCAhPT0gdW5kZWZpbmVkKSByZXR1cm4gcmVzdWx0O1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgLy8gSWYgYWxsIGF2YWlsYWJsZSBmb29kIGhlYWxzIG1vcmUgdGhhbiBuZWVkZWQsIGNob29zZSB0aGUgc21hbGxlc3QgYXZhaWxhYmxlIGhlYWwgYW1vdW50LlxyXG4gICAgICAgIGNvbnN0IHNtYWxsZXN0Rm9vZEZpcnN0ID0gWy4uLmZvb2RQcmlvcml0aWVzXS5zb3J0KChhLCBiKSA9PiBhWzFdIC0gYlsxXSk7XHJcbiAgICAgICAgZm9yIChjb25zdCBbZm9vZElkXSBvZiBzbWFsbGVzdEZvb2RGaXJzdCkge1xyXG4gICAgICAgICAgICBjb25zdCByZXN1bHQgPSB2aXJ0dWFsSW52ZW50b3J5LmZpbmRJdGVtVHlwZShmb29kSWQpO1xyXG4gICAgICAgICAgICBpZiAocmVzdWx0ICE9PSB1bmRlZmluZWQpIHJldHVybiByZXN1bHQ7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICByZXR1cm4gbnVsbDtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25TdWJzdGF0ZUNvbXBsZXRlKHN0YXRlOiBBYnN0cmFjdFN0YXRlKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHN0YXRlLmlzKFN3YXBUb0l0ZW1Qcm9jZWR1cmUpKSB7XHJcbiAgICAgICAgICAgIGlmICh0aGlzLmhhc0VhdGVuKSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRGb29kSXRlbSA9IG51bGw7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRIdW5nZXJTY29yZSA9IDA7XHJcbiAgICAgICAgICAgICAgICByZXR1cm47XHJcbiAgICAgICAgICAgIH1cclxuXHJcbiAgICAgICAgICAgIGNvbnN0IGVhdFN0ZXAgPSB0aGlzLmdldFN1YnN0YXRlKEVhdFN0ZXApO1xyXG4gICAgICAgICAgICBlYXRTdGVwLnNldEZvb2RJdGVtKHRoaXMuY3VycmVudEZvb2RJdGVtISk7XHJcbiAgICAgICAgICAgIHRoaXMuc2V0U3Vic3RhdGUoZWF0U3RlcCk7XHJcbiAgICAgICAgfSBlbHNlIGlmIChzdGF0ZS5pcyhFYXRTdGVwKSkge1xyXG4gICAgICAgICAgICB0aGlzLmhhc0VhdGVuID0gdHJ1ZTtcclxuICAgICAgICAgICAgaWYgKCF0aGlzLnRyeVN3YXBUb0FpcigpKSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRGb29kSXRlbSA9IG51bGw7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRIdW5nZXJTY29yZSA9IDA7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uU3Vic3RhdGVGYWlsdXJlKF9zdGF0ZTogQWJzdHJhY3RTdGF0ZSk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMuY3VycmVudEZvb2RJdGVtID0gbnVsbDtcclxuICAgICAgICB0aGlzLmN1cnJlbnRIdW5nZXJTY29yZSA9IDA7XHJcbiAgICAgICAgdGhpcy5zZXRTdWJzdGF0ZShudWxsKTtcclxuICAgICAgICB0aGlzLmJyb2FkY2FzdFNpZ25hbChcIm9uRmFpbHVyZVwiKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHRyeVN3YXBUb0FpcigpOiBib29sZWFuIHtcclxuICAgICAgICBpZiAoIXRoaXMuY3VycmVudEZvb2RJdGVtKSByZXR1cm4gZmFsc2U7XHJcblxyXG4gICAgICAgIGlmICh0aGlzLmN1cnJlbnRGb29kSXRlbS5hbW91bnQgPiAxKSByZXR1cm4gZmFsc2U7XHJcblxyXG4gICAgICAgIGNvbnN0IHN3YXBUb0l0ZW1Qcm9jZWR1cmUgPSB0aGlzLmdldFN1YnN0YXRlKFN3YXBUb0l0ZW1Qcm9jZWR1cmUpO1xyXG4gICAgICAgIHN3YXBUb0l0ZW1Qcm9jZWR1cmUuc2V0SXRlbShuZXcgSXRlbVN0YWNrKFwibWluZWNyYWZ0OmFpclwiKSk7XHJcbiAgICAgICAgc3dhcFRvSXRlbVByb2NlZHVyZS5zZXRTaG91bGRTY3JvbGwoZmFsc2UpO1xyXG4gICAgICAgIHN3YXBUb0l0ZW1Qcm9jZWR1cmUuc2V0V2FybXVwRHVyYXRpb24oMCk7XHJcbiAgICAgICAgc3dhcFRvSXRlbVByb2NlZHVyZS5zZXRIb2xkRHVyYXRpb24oMCk7XHJcbiAgICAgICAgdGhpcy5zZXRTdWJzdGF0ZShzd2FwVG9JdGVtUHJvY2VkdXJlKTtcclxuICAgICAgICByZXR1cm4gdHJ1ZTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25BY3RpdmVUaWNrKCk6IHZvaWQge1xyXG4gICAgICAgIC8vS2VlcCBlYXRpbmcgZm9vZCB1bnRpbCB0aGUgcm91dGluZSBzY29yZSBpcyAwXHJcbiAgICAgICAgaWYgKHRoaXMuY3VycmVudEZvb2RJdGVtID09PSBudWxsKSB0aGlzLnN0YXJ0RWF0aW5nRm9vZCgpO1xyXG4gICAgfVxyXG59XHJcbiJdLCJuYW1lcyI6WyJJdGVtU3RhY2siLCJIZWFsdGhWYXIiLCJTd2FwVG9JdGVtUHJvY2VkdXJlIiwiRWF0U3RlcCIsIkVhdFJvdXRpbmVEYXRhIiwiSW52ZW50b3J5RGF0YSIsIkludmVudG9yeUhlbHBlciIsIlZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQiLCJDb21wb3NpdGVTdGF0ZSIsInJlZ2lzdHJ5IiwiRWF0Um91dGluZSIsImNvbXB1dGVTY29yZSIsImhhc0Zvb2RJbkludmVudG9yeSIsImNvbnRleHQiLCJlbnRpdHkiLCJoZWFsdGhDb250ZXh0IiwiZ2V0VmFsdWUiLCJjdXJyZW50SGVhbHRoIiwibWF4SGVhbHRoIiwiQmFzZVNjb3JlIiwiY3VycmVudEh1bmdlclNjb3JlIiwib25JbmFjdGl2ZVRpY2siLCJIdW5nZXJTY29yZUluY3JlYXNlUGVyVGljayIsIm9uRW50ZXIiLCJzdGFydEVhdGluZ0Zvb2QiLCJmb29kIiwiY2hvb3NlQmVzdEZvb2QiLCJjdXJyZW50Rm9vZEl0ZW0iLCJoYXNFYXRlbiIsInN3YXBUb0l0ZW1Qcm9jZWR1cmUiLCJnZXRTdWJzdGF0ZSIsInNldEl0ZW0iLCJzZXRTaG91bGRTY3JvbGwiLCJzZXRXYXJtdXBEdXJhdGlvbiIsInNldEhvbGREdXJhdGlvbiIsIkhvbGRGb29kRHVyYXRpb24iLCJzZXRTdWJzdGF0ZSIsImZvb2RQcmlvcml0aWVzIiwiT2JqZWN0IiwiZW50cmllcyIsIkZvb2RQcmlvcml0eSIsInZpcnR1YWxJbnZlbnRvcnkiLCJnZXQiLCJnZXRCZXN0QXZhaWxhYmxlRm9vZCIsIm1pc3NpbmdIZWFsdGgiLCJmb29kSWQiLCJmb29kSGVhbGluZ0Ftb3VudCIsInJlc3VsdCIsImZpbmRJdGVtVHlwZSIsInVuZGVmaW5lZCIsInNtYWxsZXN0Rm9vZEZpcnN0Iiwic29ydCIsImEiLCJiIiwib25TdWJzdGF0ZUNvbXBsZXRlIiwic3RhdGUiLCJpcyIsImVhdFN0ZXAiLCJzZXRGb29kSXRlbSIsInRyeVN3YXBUb0FpciIsIm9uU3Vic3RhdGVGYWlsdXJlIiwiX3N0YXRlIiwiYnJvYWRjYXN0U2lnbmFsIiwiYW1vdW50Iiwib25BY3RpdmVUaWNrIiwiZGVmaW5pdGlvbiIsImlkZW50aWZpZXIiLCJwcmlvcml0eSIsIlByaW9yaXR5IiwiaW5pdGlhbFN0YXRlIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFTQSxTQUFTLFFBQVEsb0JBQW9CO0FBQzlDLFNBQVNDLFNBQVMsUUFBUSw2QkFBNkI7QUFDdkQsU0FBU0MsbUJBQW1CLFFBQVEsMENBQTBDO0FBQzlFLFNBQVNDLE9BQU8sUUFBUSx5QkFBeUI7QUFDakQsT0FBT0Msb0JBQW9CLHdDQUF3QztBQUNuRSxTQUFTQyxhQUFhLFFBQVEscUJBQXFCO0FBQ25ELE9BQU9DLHFCQUFxQiw0QkFBNEI7QUFDeEQsT0FBT0MsK0JBQStCLHNDQUFzQztBQUU1RSxPQUFPQyxvQkFBb0Isc0NBQXNDO0FBR2pFLE1BQU1DLFdBQVc7SUFBQ1A7SUFBcUJDO0NBQVE7QUFFL0MsT0FBTyxNQUFNTyxtQkFBbUJGO0lBWVpHLGVBQXVCO1FBQ25DLE1BQU1DLHFCQUFxQk4sZ0JBQWdCTSxrQkFBa0IsQ0FBQyxJQUFJLENBQUNDLE9BQU8sQ0FBQ0MsTUFBTTtRQUNqRixJQUFJLENBQUNGLG9CQUFvQixPQUFPO1FBRWhDLE1BQU1HLGdCQUFnQixJQUFJLENBQUNGLE9BQU8sQ0FBQ0csUUFBUSxDQUFDZjtRQUM1QyxJQUFJYyxjQUFjRSxhQUFhLEdBQUdGLGNBQWNHLFNBQVMsRUFBRSxPQUFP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