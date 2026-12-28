import { EquipmentSlot, ItemStack } from "@minecraft/server";
import EquipItemStepData from "../../data/player-brain/steps/EquipItemStepData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
import { invalidatePlayerInventory } from "../../inventory/PlayerInventoryCache.js";
export class EquipItemStep extends Step {
    setItem(item) {
        this.item = item;
    }
    setSlot(slot) {
        if (this.isActive) return;
        this.slot = slot;
    }
    setHoldDuration(duration) {
        if (this.isActive) return;
        this.holdDuration = duration;
    }
    onEnter(_memory) {
        if (this.isHandSlot()) this.holdInHand();
        else this.equipFromInventory();
    }

    isHandSlot() {
        return this.slot === undefined || this.slot === EquipmentSlot.Mainhand;
    }

    /**
     * Armour, shields and offhand items live in the player's own equipment
     * slots, so the stack moves out of the pack and onto the body.
     */
    equipFromInventory() {
        const entity = this.context.entity;
        const item = this.item;
        if (!entity || !item?.typeId) return false;
        let equipment;
        try {
            equipment = entity.getComponent?.('minecraft:equippable');
        } catch {
            equipment = undefined;
        }
        if (!equipment) return false;

        const inventory = this.context.entity?.getComponent?.('minecraft:inventory')?.container;
        if (!inventory) return false;
        let slot = -1;
        for (let i = 0; i < (inventory.size ?? 36); i++) {
            if (inventory.getItem(i)?.typeId === item.typeId) {
                slot = i;
                break;
            }
        }
        if (slot === -1) return false;

        const held = inventory.getItem(slot);
        if (!held) return false;
        try {
            // Keep enchantments, durability, name and lore: equip the real stack, not a bare typeId copy.
            const equipStack = held.clone ? held.clone() : new ItemStack(held.typeId, 1);
            equipStack.amount = 1;
            equipment.setEquipment(this.slot, equipStack);
        } catch (error) {
            console.warn('[Brain] equip failed: ' + error);
            return false;
        }
        try {
            if ((held.amount ?? 1) > 1) {
                held.amount -= 1;
                inventory.setItem(slot, held);
            } else {
                inventory.setItem(slot, undefined);
            }
            invalidatePlayerInventory(entity);
        } catch {
            // The body keeps the item if the slot cannot be written.
        }
        return true;
    }
    onActiveTick() {
        if (this.activeTicks >= this.holdDuration) {
            this.broadcastSignal("onComplete");
        }
    }
    /** Put the item in the player's hand by selecting the hotbar slot that holds it. */
    holdInHand() {
        const bot = this.context.entity;
        const item = this.item;
        if (!bot || !item?.typeId) return false;
        const inventory = this.context.entity?.getComponent?.('minecraft:inventory')?.container;
        if (!inventory) return false;

        let slot = -1;
        for (let i = 0; i < (inventory.size ?? 36); i++) {
            if (inventory.getItem(i)?.typeId === item.typeId) { slot = i; break; }
        }
        if (slot === -1) return false;

        try {
            // Hotbar slots are 0-8; move the item into one before selecting it.
            if (slot > 8) {
                const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => !inventory.getItem(i));
                if (free === undefined) return false;
                PlayerActions.moveWithin(inventory, slot, free, this.context.entity);
                slot = free;
            }
            bot.selectedSlotIndex = slot;
            return true;
        } catch (error) {
                        return false;
        }
    }

    getVirtualEquipment() {
        return this.context.entity.getMobComponent?.("VirtualEquipmentComponent");
    }
    constructor(...args){
        super(...args);
        this.item = undefined;
        this.slot = EquipmentSlot.Mainhand;
        this.holdDuration = 0;
    }
}
EquipItemStep.definition = {
    identifier: "step:equip_item",
    priority: EquipItemStepData.Priority
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkVxdWlwSXRlbVN0ZXAudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRXF1aXBtZW50U2xvdCwgSXRlbVN0YWNrIH0gZnJvbSBcIkBtaW5lY3JhZnQvc2VydmVyXCI7XHJcbmltcG9ydCBFcXVpcEl0ZW1TdGVwRGF0YSBmcm9tIFwiRGF0YS9CaWdCcmFpbi9TdGVwcy9FcXVpcEl0ZW1TdGVwRGF0YVwiO1xyXG5pbXBvcnQgVmlydHVhbEVxdWlwbWVudENvbXBvbmVudCBmcm9tIFwiSW52ZW50b3J5L1ZpcnR1YWxFcXVpcG1lbnRDb21wb25lbnRcIjtcclxuaW1wb3J0IEFic3RyYWN0U3RhdGUgZnJvbSBcIlN0YXRlU2tlbGV0b24vU3RhdGVzL0Fic3RyYWN0U3RhdGVcIjtcclxuaW1wb3J0IHR5cGUgeyBTdGF0ZURlZmluaXRpb24sIFN0YXRlTWVtb3J5IH0gZnJvbSBcIlN0YXRlU2tlbGV0b24vVHlwZXNcIjtcclxuXHJcbmV4cG9ydCBjbGFzcyBFcXVpcEl0ZW1TdGVwIGV4dGVuZHMgQWJzdHJhY3RTdGF0ZSB7XHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IGRlZmluaXRpb246IFN0YXRlRGVmaW5pdGlvbiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInN0ZXA6ZXF1aXBfaXRlbVwiLFxyXG4gICAgICAgIHByaW9yaXR5OiBFcXVpcEl0ZW1TdGVwRGF0YS5Qcmlvcml0eSxcclxuICAgIH07XHJcblxyXG4gICAgcHJpdmF0ZSBpdGVtOiBJdGVtU3RhY2sgfCB1bmRlZmluZWQgPSB1bmRlZmluZWQ7XHJcbiAgICBwcml2YXRlIHNsb3Q6IEVxdWlwbWVudFNsb3QgPSBFcXVpcG1lbnRTbG90Lk1haW5oYW5kO1xyXG4gICAgcHJpdmF0ZSBob2xkRHVyYXRpb246IG51bWJlciA9IDA7XHJcblxyXG4gICAgcHVibGljIHNldEl0ZW0oaXRlbTogSXRlbVN0YWNrIHwgdW5kZWZpbmVkKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5pdGVtID0gaXRlbTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc2V0U2xvdChzbG90OiBFcXVpcG1lbnRTbG90KTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHRoaXMuaXNBY3RpdmUpIHJldHVybjtcclxuICAgICAgICB0aGlzLnNsb3QgPSBzbG90O1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzZXRIb2xkRHVyYXRpb24oZHVyYXRpb246IG51bWJlcik6IHZvaWQge1xyXG4gICAgICAgIGlmICh0aGlzLmlzQWN0aXZlKSByZXR1cm47XHJcbiAgICAgICAgdGhpcy5ob2xkRHVyYXRpb24gPSBkdXJhdGlvbjtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgb3ZlcnJpZGUgb25FbnRlcihfbWVtb3J5PzogU3RhdGVNZW1vcnkpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLmdldFZpcnR1YWxFcXVpcG1lbnQoKS5zZXRTbG90KHRoaXMuc2xvdCwgdGhpcy5pdGVtID8/IHVuZGVmaW5lZCk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG92ZXJyaWRlIG9uQWN0aXZlVGljaygpOiB2b2lkIHtcclxuICAgICAgICBpZiAodGhpcy5hY3RpdmVUaWNrcyA+PSB0aGlzLmhvbGREdXJhdGlvbikge1xyXG4gICAgICAgICAgICB0aGlzLmJyb2FkY2FzdFNpZ25hbChcIm9uQ29tcGxldGVcIik7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgZ2V0VmlydHVhbEVxdWlwbWVudCgpOiBWaXJ0dWFsRXF1aXBtZW50Q29tcG9uZW50IHtcclxuICAgICAgICByZXR1cm4gdGhpcy5jb250ZXh0LmVudGl0eS5nZXRNb2JDb21wb25lbnQoXCJWaXJ0dWFsRXF1aXBtZW50Q29tcG9uZW50XCIpITtcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsiRXF1aXBtZW50U2xvdCIsIkVxdWlwSXRlbVN0ZXBEYXRhIiwiQWJzdHJhY3RTdGF0ZSIsIkVxdWlwSXRlbVN0ZXAiLCJzZXRJdGVtIiwiaXRlbSIsInNldFNsb3QiLCJzbG90IiwiaXNBY3RpdmUiLCJzZXRIb2xkRHVyYXRpb24iLCJkdXJhdGlvbiIsImhvbGREdXJhdGlvbiIsIm9uRW50ZXIiLCJfbWVtb3J5IiwiZ2V0VmlydHVhbEVxdWlwbWVudCIsInVuZGVmaW5lZCIsIm9uQWN0aXZlVGljayIsImFjdGl2ZVRpY2tzIiwiYnJvYWRjYXN0U2lnbmFsIiwiY29udGV4dCIsImVudGl0eSIsImdldE1vYkNvbXBvbmVudCIsIk1haW5oYW5kIiwiZGVmaW5pdGlvbiIsImlkZW50aWZpZXIiLCJwcmlvcml0eSIsIlByaW9yaXR5Il0sIm1hcHBpbmdzIjoiQUFBQSxTQUFTQSxhQUFhLFFBQW1CLG9CQUFvQjtBQUM3RCxPQUFPQyx1QkFBdUIsd0NBQXdDO0FBRXRFLE9BQU9DLG1CQUFtQixxQ0FBcUM7QUFHL0QsT0FBTyxNQUFNQyxzQkFBc0JEO0lBVXhCRSxRQUFRQyxJQUEyQixFQUFRO1FBQzlDLElBQUksQ0FBQ0EsSUFBSSxHQUFHQTtJQUNoQjtJQUVPQyxRQUFRQyxJQUFtQixFQUFRO1FBQ3RDLElBQUksSUFBSSxDQUFDQyxRQUFRLEVBQUU7UUFDbkIsSUFBSSxDQUFDRCxJQUFJLEdBQUdBO0lBQ2hCO0lBRU9FLGdCQUFnQkMsUUFBZ0IsRUFBUTtRQUMzQyxJQUFJLElBQUksQ0FBQ0YsUUFBUSxFQUFFO1FBQ25CLElBQUksQ0FBQ0csWUFBWSxHQUFHRDtJQUN4QjtJQUVnQkUsUUFBUUMsT0FBcUIsRUFBUTtRQUNqRCxJQUFJLENBQUNDLG1CQUFtQixHQUFHUixPQUFPLENBQUMsSUFBSSxDQUFDQyxJQUFJLEVBQUUsSUFBSSxDQUFDRixJQUFJLElBQUlVO0lBQy9EO0lBRW1CQyxlQUFxQjtRQUNwQyxJQUFJLElBQUksQ0FBQ0MsV0FBVyxJQUFJLElBQUksQ0FBQ04sWUFBWSxFQUFFO1lBQ3ZDLElBQUksQ0FBQ08sZUFBZSxDQUFDO1FBQ3pCO0lBQ0o7SUFFUUosc0JBQWlEO1FBQ3JELE9BQU8sSUFBSSxDQUFDSyxPQUFPLENBQUNDLE1BQU0sQ0FBQ0MsZUFBZSxDQUFDO0lBQy9DOzs7YUE5QlFoQixPQUE4QlU7YUFDOUJSLE9BQXNCUCxjQUFjc0IsUUFBUTthQUM1Q1gsZUFBdUI7O0FBNkJuQztBQXJDYVIsY0FDY29CLGFBQThCO0lBQ2pEQyxZQUFZO0lBQ1pDLFVBQVV4QixrQkFBa0J5QixRQUFRO0FBQ3hDIn0=