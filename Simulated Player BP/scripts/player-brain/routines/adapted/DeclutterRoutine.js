import { system } from "@minecraft/server";
import { ThrowItemProcedure } from "../../procedures/ThrowItemProcedure.js";
import DeclutterRoutineData from "../../../data/player-brain/routines/DeclutterRoutineData.js";
import { InventoryData } from "../../../data/InventoryData.js";
import InventoryHelper from "../../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../../inventory/VirtualInventoryComponent.js";
import { Routine } from "../../Routine.js";
const registry = [
    ThrowItemProcedure
];
export class DeclutterRoutine extends Routine {
    computeScore() {
        if (this.slotsToThrow.length > 0) return DeclutterRoutineData.BaseScore;
        if (this.declutterScore < 1) return 0;
        // Inventory scans are costly with many bots. Check for clutter at most
        // once per second instead of on every brain tick.
        const now = system.currentTick;
        if (now < this.nextClutterCheckTick) {
            return this.hasClutterCached ? DeclutterRoutineData.BaseScore : 0;
        }
        this.nextClutterCheckTick = now + 20;
        this.hasClutterCached = this.hasClutter();
        if (!this.hasClutterCached) {
            // Reset declutter score if no clutter is found
            this.declutterScore = 0;
            return 0;
        }
        return DeclutterRoutineData.BaseScore;
    }
    onInactiveTick() {
        this.declutterScore += DeclutterRoutineData.DeclutterScoreIncreasePerTick;
    }
    onEnter() {
        this.hasClutterCached = false;
        this.slotsToThrow = this.getItemSlotsToThrow();
        this.throwNextItem();
    }
    throwNextItem() {
        if (this.slotsToThrow.length === 0) return this.complete();
        this.setSubstate(null);
        const slot = this.slotsToThrow.shift();
        const throwItemProcedure = this.getSubstate(ThrowItemProcedure);
        throwItemProcedure.setSlot(slot);
        throwItemProcedure.setIsClutter(true);
        this.setSubstate(throwItemProcedure);
    }
    onSubstateComplete(state) {
        if (state.is(ThrowItemProcedure)) {
            this.throwNextItem();
        }
    }
    complete() {
        this.slotsToThrow = [];
        this.declutterScore = 0;
        this.setSubstate(null);
        this.broadcastSignal("onComplete");
    }
    onSubstateFailure(_state) {
        this.slotsToThrow = [];
        this.declutterScore = 0;
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }
    hasClutter() {
        return this.getItemSlotsToThrow().length > 0;
    }
    /** Returns a list of inventory slots containing items to throw. */ getItemSlotsToThrow() {
        const entity = this.context.entity;
        const slots = VirtualInventoryComponent.get(entity).slots;
        const bestGear = InventoryHelper.getBestGearInInventory(entity);
        const slotsToThrow = [];
        for(let slot = 0; slot < slots.length; slot++){
            const item = slots[slot];
            if (!item) continue;
            // Throw gear that is worse than the best of its type
            const isBetter = InventoryHelper.isBetterGear(item, bestGear);
            if (isBetter === false) {
                slotsToThrow.push(slot);
                continue;
            }
            // Don't apply useless-item check to gear we're keeping
            if (InventoryHelper.isGear(item.typeId)) continue;
            // Throw useless items (value 1, not a pathable block, not food)
            const value = InventoryHelper.getItemValue(item.typeId);
            if (value !== InventoryData.DefaultItemValue) continue;
            if (item.typeId in InventoryData.PathingBlockPriorities) continue;
            if (item.typeId in InventoryData.FoodPriority) continue;
            slotsToThrow.push(slot);
        }
        return slotsToThrow;
    }
    constructor(...args){
        super(...args);
        this.declutterScore = 0;
        this.slotsToThrow = [];
        this.nextClutterCheckTick = 0;
        this.hasClutterCached = false;
    }
}
DeclutterRoutine.definition = {
    identifier: "routine:declutter",
    priority: DeclutterRoutineData.Priority,
    registry: registry,
    initialState: null
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkRlY2x1dHRlclJvdXRpbmUudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgVGhyb3dJdGVtUHJvY2VkdXJlIH0gZnJvbSBcIkJpZ0JyYWluL1Byb2NlZHVyZXMvVGhyb3dJdGVtUHJvY2VkdXJlXCI7XHJcbmltcG9ydCBEZWNsdXR0ZXJSb3V0aW5lRGF0YSBmcm9tIFwiRGF0YS9CaWdCcmFpbi9Sb3V0aW5lcy9EZWNsdXR0ZXJSb3V0aW5lRGF0YVwiO1xyXG5pbXBvcnQgeyBJbnZlbnRvcnlEYXRhIH0gZnJvbSBcIkRhdGEvSW52ZW50b3J5RGF0YVwiO1xyXG5pbXBvcnQgSW52ZW50b3J5SGVscGVyIGZyb20gXCJJbnZlbnRvcnkvSW52ZW50b3J5SGVscGVyXCI7XHJcbmltcG9ydCBWaXJ0dWFsSW52ZW50b3J5Q29tcG9uZW50IGZyb20gXCJJbnZlbnRvcnkvVmlydHVhbEludmVudG9yeUNvbXBvbmVudFwiO1xyXG5pbXBvcnQgQWJzdHJhY3RTdGF0ZSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9TdGF0ZXMvQWJzdHJhY3RTdGF0ZVwiO1xyXG5pbXBvcnQgQ29tcG9zaXRlU3RhdGUgZnJvbSBcIlN0YXRlU2tlbGV0b24vU3RhdGVzL0NvbXBvc2l0ZVN0YXRlXCI7XHJcbmltcG9ydCB0eXBlIHsgQ29tcG9zaXRlU3RhdGVEZWZpbml0aW9uIH0gZnJvbSBcIlN0YXRlU2tlbGV0b24vVHlwZXNcIjtcclxuXHJcbmNvbnN0IHJlZ2lzdHJ5ID0gW1Rocm93SXRlbVByb2NlZHVyZV0gYXMgY29uc3Q7XHJcblxyXG5leHBvcnQgY2xhc3MgRGVjbHV0dGVyUm91dGluZSBleHRlbmRzIENvbXBvc2l0ZVN0YXRlPHR5cGVvZiByZWdpc3RyeT4ge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBDb21wb3NpdGVTdGF0ZURlZmluaXRpb248dHlwZW9mIHJlZ2lzdHJ5PiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInJvdXRpbmU6ZGVjbHV0dGVyXCIsXHJcbiAgICAgICAgcHJpb3JpdHk6IERlY2x1dHRlclJvdXRpbmVEYXRhLlByaW9yaXR5LFxyXG4gICAgICAgIHJlZ2lzdHJ5OiByZWdpc3RyeSxcclxuICAgICAgICBpbml0aWFsU3RhdGU6IG51bGwsXHJcbiAgICB9O1xyXG5cclxuICAgIHByaXZhdGUgZGVjbHV0dGVyU2NvcmUgPSAwO1xyXG4gICAgcHJpdmF0ZSBzbG90c1RvVGhyb3c6IG51bWJlcltdID0gW107XHJcblxyXG4gICAgcHVibGljIG92ZXJyaWRlIGNvbXB1dGVTY29yZSgpOiBudW1iZXIge1xyXG4gICAgICAgIGlmICh0aGlzLnNsb3RzVG9UaHJvdy5sZW5ndGggPiAwKSByZXR1cm4gRGVjbHV0dGVyUm91dGluZURhdGEuQmFzZVNjb3JlO1xyXG5cclxuICAgICAgICBpZiAodGhpcy5kZWNsdXR0ZXJTY29yZSA8IDEpIHJldHVybiAwO1xyXG5cclxuICAgICAgICBpZiAoIXRoaXMuaGFzQ2x1dHRlcigpKSB7XHJcbiAgICAgICAgICAgIC8vIFJlc2V0IGRlY2x1dHRlciBzY29yZSBpZiBubyBjbHV0dGVyIGlzIGZvdW5kXHJcbiAgICAgICAgICAgIHRoaXMuZGVjbHV0dGVyU2NvcmUgPSAwO1xyXG4gICAgICAgICAgICByZXR1cm4gMDtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHJldHVybiBEZWNsdXR0ZXJSb3V0aW5lRGF0YS5CYXNlU2NvcmU7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uSW5hY3RpdmVUaWNrKCk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMuZGVjbHV0dGVyU2NvcmUgKz0gRGVjbHV0dGVyUm91dGluZURhdGEuRGVjbHV0dGVyU2NvcmVJbmNyZWFzZVBlclRpY2s7XHJcbiAgICB9XHJcblxyXG4gICAgcHJvdGVjdGVkIG9uRW50ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5zbG90c1RvVGhyb3cgPSB0aGlzLmdldEl0ZW1TbG90c1RvVGhyb3coKTtcclxuICAgICAgICB0aGlzLnRocm93TmV4dEl0ZW0oKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHRocm93TmV4dEl0ZW0oKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHRoaXMuc2xvdHNUb1Rocm93Lmxlbmd0aCA9PT0gMCkgcmV0dXJuIHRoaXMuY29tcGxldGUoKTtcclxuXHJcbiAgICAgICAgdGhpcy5zZXRTdWJzdGF0ZShudWxsKTtcclxuXHJcbiAgICAgICAgY29uc3Qgc2xvdCA9IHRoaXMuc2xvdHNUb1Rocm93LnNoaWZ0KCkhO1xyXG4gICAgICAgIGNvbnN0IHRocm93SXRlbVByb2NlZHVyZSA9IHRoaXMuZ2V0U3Vic3RhdGUoVGhyb3dJdGVtUHJvY2VkdXJlKTtcclxuICAgICAgICB0aHJvd0l0ZW1Qcm9jZWR1cmUuc2V0U2xvdChzbG90KTtcclxuICAgICAgICB0aHJvd0l0ZW1Qcm9jZWR1cmUuc2V0SXNDbHV0dGVyKHRydWUpO1xyXG4gICAgICAgIHRoaXMuc2V0U3Vic3RhdGUodGhyb3dJdGVtUHJvY2VkdXJlKTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25TdWJzdGF0ZUNvbXBsZXRlKHN0YXRlOiBBYnN0cmFjdFN0YXRlKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHN0YXRlLmlzKFRocm93SXRlbVByb2NlZHVyZSkpIHtcclxuICAgICAgICAgICAgdGhpcy50aHJvd05leHRJdGVtKCk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG4gICAgcHJpdmF0ZSBjb21wbGV0ZSgpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLnNsb3RzVG9UaHJvdyA9IFtdO1xyXG4gICAgICAgIHRoaXMuZGVjbHV0dGVyU2NvcmUgPSAwO1xyXG4gICAgICAgIHRoaXMuc2V0U3Vic3RhdGUobnVsbCk7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkNvbXBsZXRlXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHByb3RlY3RlZCBvblN1YnN0YXRlRmFpbHVyZShfc3RhdGU6IEFic3RyYWN0U3RhdGUpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLnNsb3RzVG9UaHJvdyA9IFtdO1xyXG4gICAgICAgIHRoaXMuZGVjbHV0dGVyU2NvcmUgPSAwO1xyXG4gICAgICAgIHRoaXMuc2V0U3Vic3RhdGUobnVsbCk7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBoYXNDbHV0dGVyKCk6IGJvb2xlYW4ge1xyXG4gICAgICAgIHJldHVybiB0aGlzLmdldEl0ZW1TbG90c1RvVGhyb3coKS5sZW5ndGggPiAwO1xyXG4gICAgfVxyXG5cclxuICAgIC8qKiBSZXR1cm5zIGEgbGlzdCBvZiBpbnZlbnRvcnkgc2xvdHMgY29udGFpbmluZyBpdGVtcyB0byB0aHJvdy4gKi9cclxuICAgIHByaXZhdGUgZ2V0SXRlbVNsb3RzVG9UaHJvdygpOiBudW1iZXJbXSB7XHJcbiAgICAgICAgY29uc3QgZW50aXR5ID0gdGhpcy5jb250ZXh0LmVudGl0eTtcclxuICAgICAgICBjb25zdCBzbG90cyA9IFZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQuZ2V0KGVudGl0eSkuc2xvdHM7XHJcbiAgICAgICAgY29uc3QgYmVzdEdlYXIgPSBJbnZlbnRvcnlIZWxwZXIuZ2V0QmVzdEdlYXJJbkludmVudG9yeShlbnRpdHkpO1xyXG4gICAgICAgIGNvbnN0IHNsb3RzVG9UaHJvdzogbnVtYmVyW10gPSBbXTtcclxuXHJcbiAgICAgICAgZm9yIChsZXQgc2xvdCA9IDA7IHNsb3QgPCBzbG90cy5sZW5ndGg7IHNsb3QrKykge1xyXG4gICAgICAgICAgICBjb25zdCBpdGVtID0gc2xvdHNbc2xvdF07XHJcbiAgICAgICAgICAgIGlmICghaXRlbSkgY29udGludWU7XHJcblxyXG4gICAgICAgICAgICAvLyBUaHJvdyBnZWFyIHRoYXQgaXMgd29yc2UgdGhhbiB0aGUgYmVzdCBvZiBpdHMgdHlwZVxyXG4gICAgICAgICAgICBjb25zdCBpc0JldHRlciA9IEludmVudG9yeUhlbHBlci5pc0JldHRlckdlYXIoaXRlbSwgYmVzdEdlYXIpO1xyXG4gICAgICAgICAgICBpZiAoaXNCZXR0ZXIgPT09IGZhbHNlKSB7XHJcbiAgICAgICAgICAgICAgICBzbG90c1RvVGhyb3cucHVzaChzbG90KTtcclxuICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xyXG4gICAgICAgICAgICB9XHJcblxyXG4gICAgICAgICAgICAvLyBEb24ndCBhcHBseSB1c2VsZXNzLWl0ZW0gY2hlY2sgdG8gZ2VhciB3ZSdyZSBrZWVwaW5nXHJcbiAgICAgICAgICAgIGlmIChJbnZlbnRvcnlIZWxwZXIuaXNHZWFyKGl0ZW0udHlwZUlkKSkgY29udGludWU7XHJcblxyXG4gICAgICAgICAgICAvLyBUaHJvdyB1c2VsZXNzIGl0ZW1zICh2YWx1ZSAxLCBub3QgYSBwYXRoYWJsZSBibG9jaywgbm90IGZvb2QpXHJcbiAgICAgICAgICAgIGNvbnN0IHZhbHVlID0gSW52ZW50b3J5SGVscGVyLmdldEl0ZW1WYWx1ZShpdGVtLnR5cGVJZCk7XHJcbiAgICAgICAgICAgIGlmICh2YWx1ZSAhPT0gSW52ZW50b3J5RGF0YS5EZWZhdWx0SXRlbVZhbHVlKSBjb250aW51ZTtcclxuICAgICAgICAgICAgaWYgKGl0ZW0udHlwZUlkIGluIEludmVudG9yeURhdGEuUGF0aGluZ0Jsb2NrUHJpb3JpdGllcykgY29udGludWU7XHJcbiAgICAgICAgICAgIGlmIChpdGVtLnR5cGVJZCBpbiBJbnZlbnRvcnlEYXRhLkZvb2RQcmlvcml0eSkgY29udGludWU7XHJcblxyXG4gICAgICAgICAgICBzbG90c1RvVGhyb3cucHVzaChzbG90KTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHJldHVybiBzbG90c1RvVGhyb3c7XHJcbiAgICB9XHJcbn1cclxuIl0sIm5hbWVzIjpbIlRocm93SXRlbVByb2NlZHVyZSIsIkRlY2x1dHRlclJvdXRpbmVEYXRhIiwiSW52ZW50b3J5RGF0YSIsIkludmVudG9yeUhlbHBlciIsIlZpcnR1YWxJbnZlbnRvcnlDb21wb25lbnQiLCJDb21wb3NpdGVTdGF0ZSIsInJlZ2lzdHJ5IiwiRGVjbHV0dGVyUm91dGluZSIsImNvbXB1dGVTY29yZSIsInNsb3RzVG9UaHJvdyIsImxlbmd0aCIsIkJhc2VTY29yZSIsImRlY2x1dHRlclNjb3JlIiwiaGFzQ2x1dHRlciIsIm9uSW5hY3RpdmVUaWNrIiwiRGVjbHV0dGVyU2NvcmVJbmNyZWFzZVBlclRpY2siLCJvbkVudGVyIiwiZ2V0SXRlbVNsb3RzVG9UaHJvdyIsInRocm93TmV4dEl0ZW0iLCJjb21wbGV0ZSIsInNldFN1YnN0YXRlIiwic2xvdCIsInNoaWZ0IiwidGhyb3dJdGVtUHJvY2VkdXJlIiwiZ2V0U3Vic3RhdGUiLCJzZXRTbG90Iiwic2V0SXNDbHV0dGVyIiwib25TdWJzdGF0ZUNvbXBsZXRlIiwic3RhdGUiLCJpcyIsImJyb2FkY2FzdFNpZ25hbCIsIm9uU3Vic3RhdGVGYWlsdXJlIiwiX3N0YXRlIiwiZW50aXR5IiwiY29udGV4dCIsInNsb3RzIiwiZ2V0IiwiYmVzdEdlYXIiLCJnZXRCZXN0R2VhckluSW52ZW50b3J5IiwiaXRlbSIsImlzQmV0dGVyIiwiaXNCZXR0ZXJHZWFyIiwicHVzaCIsImlzR2VhciIsInR5cGVJZCIsInZhbHVlIiwiZ2V0SXRlbVZhbHVlIiwiRGVmYXVsdEl0ZW1WYWx1ZSIsIlBhdGhpbmdCbG9ja1ByaW9yaXRpZXMiLCJGb29kUHJpb3JpdHkiLCJkZWZpbml0aW9uIiwiaWRlbnRpZmllciIsInByaW9yaXR5IiwiUHJpb3JpdHkiLCJpbml0aWFsU3RhdGUiXSwibWFwcGluZ3MiOiJBQUFBLFNBQVNBLGtCQUFrQixRQUFRLHlDQUF5QztBQUM1RSxPQUFPQywwQkFBMEIsOENBQThDO0FBQy9FLFNBQVNDLGFBQWEsUUFBUSxxQkFBcUI7QUFDbkQsT0FBT0MscUJBQXFCLDRCQUE0QjtBQUN4RCxPQUFPQywrQkFBK0Isc0NBQXNDO0FBRTVFLE9BQU9DLG9CQUFvQixzQ0FBc0M7QUFHakUsTUFBTUMsV0FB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