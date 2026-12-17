import { system } from "@minecraft/server";
import { NearbyOwnedItemsVar } from "../../context/NearbyOwnedItemsVar.js";
import { MineBlocksProcedure } from "../../procedures/MineBlocksProcedure.js";
import { TryPickupItemsProcedure } from "../../procedures/TryPickupItemsProcedure.js";
import PickupRoutineData from "../../../data/player-brain/routines/PickupRoutineData.js";
import { Routine } from "../../Routine.js";
const registry = [
    TryPickupItemsProcedure
];
/** Unowned drops are worth less than drops the bot made itself. */
const STRAY_ITEM_SCORE_FACTOR = 0.9;
/** How far the bot will walk to a drop it did not cause. */
const STRAY_ITEM_RADIUS = 16;
/** Scanning every tick is wasteful, so the result is reused briefly. */
const STRAY_SCAN_INTERVAL = 10;
const IGNORED_TAGS = ["simulated:thrown", "simulated:clutter"];
export class PickupRoutine extends Routine {
    computeScore() {
        if (this.inactiveTicks < PickupRoutineData.CooldownTicks) return 0;
        // Don't allow pickup routine if AIP is mining blocks
        if (this.context.stateComponent.hasActiveState(MineBlocksProcedure)) return 0;
        const isInSubstate = this.currentSubstate?.isActive;
        if (this.isActive && !isInSubstate) return 0;
        const nearbyOwnedItems = this.context.getValue(NearbyOwnedItemsVar);
        if (nearbyOwnedItems.length > 0) return PickupRoutineData.BaseScore;
        // Anything lying on the ground gets walked to, not pulled into the pack.
        return this.hasStrayItems() ? PickupRoutineData.BaseScore * STRAY_ITEM_SCORE_FACTOR : 0;
    }
    hasStrayItems() {
        const entity = this.context.entity;
        if (!entity) return false;
        if (system.currentTick < this.nextStrayScanTick) return this.strayItemsFound === true;
        this.nextStrayScanTick = system.currentTick + STRAY_SCAN_INTERVAL;
        this.strayItemsFound = false;
        try {
            const drops = entity.dimension.getEntities({
                location: entity.location,
                type: "minecraft:item",
                maxDistance: STRAY_ITEM_RADIUS,
                excludeTags: IGNORED_TAGS
            });
            this.strayItemsFound = Array.isArray(drops) && drops.length > 0;
        } catch {
            this.strayItemsFound = false;
        }
        return this.strayItemsFound;
    }
    constructor(...args) {
        super(...args);
        this.nextStrayScanTick = 0;
        this.strayItemsFound = false;
    }
    onEnter() {
        this.startPickup();
    }
    onActiveTick() {
        if (!this.currentSubstate) this.startPickup();
    }
    startPickup() {
        const tryPickupItems = this.getSubstate(TryPickupItemsProcedure);
        if (!tryPickupItems) return;
        tryPickupItems.setDistanceType("far");
        this.setSubstate(tryPickupItems);
    }
    onSubstateComplete(_state) {
        this.setSubstate(null);
        this.broadcastSignal("onComplete");
    }
    onSubstateFailure() {
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }
}
PickupRoutine.definition = {
    identifier: "routine:pickup",
    priority: PickupRoutineData.Priority,
    registry,
    initialState: null
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIlBpY2t1cFJvdXRpbmUudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgTmVhcmJ5T3duZWRJdGVtc1ZhciB9IGZyb20gXCJCaWdCcmFpbi9Db250ZXh0L05lYXJieU93bmVkSXRlbXNWYXJcIjtcclxuaW1wb3J0IHsgTWluZUJsb2Nrc1Byb2NlZHVyZSB9IGZyb20gXCJCaWdCcmFpbi9Qcm9jZWR1cmVzL01pbmVCbG9ja3NQcm9jZWR1cmVcIjtcclxuaW1wb3J0IHsgVHJ5UGlja3VwSXRlbXNQcm9jZWR1cmUgfSBmcm9tIFwiQmlnQnJhaW4vUHJvY2VkdXJlcy9UcnlQaWNrdXBJdGVtc1Byb2NlZHVyZVwiO1xyXG5pbXBvcnQgUGlja3VwUm91dGluZURhdGEgZnJvbSBcIkRhdGEvQmlnQnJhaW4vUm91dGluZXMvUGlja3VwUm91dGluZURhdGFcIjtcclxuaW1wb3J0IEFic3RyYWN0U3RhdGUgZnJvbSBcIlN0YXRlU2tlbGV0b24vU3RhdGVzL0Fic3RyYWN0U3RhdGVcIjtcclxuaW1wb3J0IENvbXBvc2l0ZVN0YXRlIGZyb20gXCJTdGF0ZVNrZWxldG9uL1N0YXRlcy9Db21wb3NpdGVTdGF0ZVwiO1xyXG5pbXBvcnQgdHlwZSB7IENvbXBvc2l0ZVN0YXRlRGVmaW5pdGlvbiB9IGZyb20gXCJTdGF0ZVNrZWxldG9uL1R5cGVzXCI7XHJcblxyXG5jb25zdCByZWdpc3RyeSA9IFtUcnlQaWNrdXBJdGVtc1Byb2NlZHVyZV0gYXMgY29uc3Q7XHJcblxyXG5leHBvcnQgY2xhc3MgUGlja3VwUm91dGluZSBleHRlbmRzIENvbXBvc2l0ZVN0YXRlPHR5cGVvZiByZWdpc3RyeT4ge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBDb21wb3NpdGVTdGF0ZURlZmluaXRpb248dHlwZW9mIHJlZ2lzdHJ5PiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInJvdXRpbmU6cGlja3VwXCIsXHJcbiAgICAgICAgcHJpb3JpdHk6IFBpY2t1cFJvdXRpbmVEYXRhLlByaW9yaXR5LFxyXG4gICAgICAgIHJlZ2lzdHJ5LFxyXG4gICAgICAgIGluaXRpYWxTdGF0ZTogbnVsbCxcclxuICAgIH07XHJcblxyXG4gICAgcHVibGljIG92ZXJyaWRlIGNvbXB1dGVTY29yZSgpOiBudW1iZXIge1xyXG4gICAgICAgIGlmICh0aGlzLmluYWN0aXZlVGlja3MgPCBQaWNrdXBSb3V0aW5lRGF0YS5Db29sZG93blRpY2tzKSByZXR1cm4gMDtcclxuXHJcbiAgICAgICAgLy8gRG9uJ3QgYWxsb3cgcGlja3VwIHJvdXRpbmUgaWYgQUlQIGlzIG1pbmluZyBibG9ja3NcclxuICAgICAgICBpZiAodGhpcy5jb250ZXh0LnN0YXRlQ29tcG9uZW50Lmhhc0FjdGl2ZVN0YXRlKE1pbmVCbG9ja3NQcm9jZWR1cmUpKSByZXR1cm4gMDtcclxuXHJcbiAgICAgICAgY29uc3QgaXNJblN1YnN0YXRlID0gdGhpcy5jdXJyZW50U3Vic3RhdGU/LmlzQWN0aXZlO1xyXG4gICAgICAgIGlmICh0aGlzLmlzQWN0aXZlICYmICFpc0luU3Vic3RhdGUpIHJldHVybiAwO1xyXG5cclxuICAgICAgICBjb25zdCBuZWFyYnlPd25lZEl0ZW1zID0gdGhpcy5jb250ZXh0LmdldFZhbHVlKE5lYXJieU93bmVkSXRlbXNWYXIpO1xyXG4gICAgICAgIGNvbnN0IGhhc05lYXJieU93bmVkSXRlbXMgPSBuZWFyYnlPd25lZEl0ZW1zLmxlbmd0aCA+IDA7XHJcblxyXG4gICAgICAgIHJldHVybiBoYXNOZWFyYnlPd25lZEl0ZW1zID8gUGlja3VwUm91dGluZURhdGEuQmFzZVNjb3JlIDogMDtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb3ZlcnJpZGUgb25FbnRlcigpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCB0cnlQaWNrdXBJdGVtcyA9IHRoaXMuZ2V0U3Vic3RhdGUoVHJ5UGlja3VwSXRlbXNQcm9jZWR1cmUpO1xyXG4gICAgICAgIHRyeVBpY2t1cEl0ZW1zLnNldERpc3RhbmNlVHlwZShcImZhclwiKTtcclxuICAgICAgICB0aGlzLnNldFN1YnN0YXRlKHRyeVBpY2t1cEl0ZW1zKTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb3ZlcnJpZGUgb25TdWJzdGF0ZUNvbXBsZXRlKF9zdGF0ZTogQWJzdHJhY3RTdGF0ZSk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMuc2V0U3Vic3RhdGUobnVsbCk7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkNvbXBsZXRlXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHByb3RlY3RlZCBvdmVycmlkZSBvblN1YnN0YXRlRmFpbHVyZSgpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLnNldFN1YnN0YXRlKG51bGwpO1xyXG4gICAgICAgIHRoaXMuYnJvYWRjYXN0U2lnbmFsKFwib25GYWlsdXJlXCIpO1xyXG4gICAgfVxyXG59XHJcbiJdLCJuYW1lcyI6WyJOZWFyYnlPd25lZEl0ZW1zVmFyIiwiTWluZUJsb2Nrc1Byb2NlZHVyZSIsIlRyeVBpY2t1cEl0ZW1zUHJvY2VkdXJlIiwiUGlja3VwUm91dGluZURhdGEiLCJDb21wb3NpdGVTdGF0ZSIsInJlZ2lzdHJ5IiwiUGlja3VwUm91dGluZSIsImNvbXB1dGVTY29yZSIsImluYWN0aXZlVGlja3MiLCJDb29sZG93blRpY2tzIiwiY29udGV4dCIsInN0YXRlQ29tcG9uZW50IiwiaGFzQWN0aXZlU3RhdGUiLCJpc0luU3Vic3RhdGUiLCJjdXJyZW50U3Vic3RhdGUiLCJpc0FjdGl2ZSIsIm5lYXJieU93bmVkSXRlbXMiLCJnZXRWYWx1ZSIsImhhc05lYXJieU93bmVkSXRlbXMiLCJsZW5ndGgiLCJCYXNlU2NvcmUiLCJvbkVudGVyIiwidHJ5UGlja3VwSXRlbXMiLCJnZXRTdWJzdGF0ZSIsInNldERpc3RhbmNlVHlwZSIsInNldFN1YnN0YXRlIiwib25TdWJzdGF0ZUNvbXBsZXRlIiwiX3N0YXRlIiwiYnJvYWRjYXN0U2lnbmFsIiwib25TdWJzdGF0ZUZhaWx1cmUiLCJkZWZpbml0aW9uIiwiaWRlbnRpZmllciIsInByaW9yaXR5IiwiUHJpb3JpdHkiLCJpbml0aWFsU3RhdGUiXSwibWFwcGluZ3MiOiJBQUFBLFNBQVNBLG1CQUFtQixRQUFRLHVDQUF1QztBQUMzRSxTQUFTQyxtQkFBbUIsUUFBUSwwQ0FBMEM7QUFDOUUsU0FBU0MsdUJBQXVCLFFBQVEsOENBQThDO0FBQ3RGLE9BQU9DLHVCQUF1QiwyQ0FBMkM7QUFFekUsT0FBT0Msb0JBQW9CLHNDQUFzQztBQUdqRSxNQUFNQyxXQUFXO0lBQUNIO0NBQXdCO0FBRTFDLE9BQU8sTUFBTUksc0JBQXNCRjtJQVFmRyxlQUF1QjtRQUNuQyxJQUFJLElBQUksQ0FBQ0MsYUFBYSxHQUFHTCxrQkFBa0JNLGFBQWEsRUFBRSxPQUFPO1FBRWpFLHFEQUFxRDtRQUNyRCxJQUFJLElBQUksQ0FBQ0MsT0FBTyxDQUFDQyxjQUFjLENBQUNDLGNBQWMsQ0FBQ1gsc0JBQXNCLE9BQU87UUFFNUUsTUFBTVksZUFBZSxJQUFJLENBQUNDLGVBQWUsRUFBRUM7UUFDM0MsSUFBSSxJQUFJLENBQUNBLFFBQVEsSUFBSSxDQUFDRixjQUFjLE9BQU87UUFFM0MsTUFBTUcsbUJBQW1CLElBQUksQ0FBQ04sT0FBTyxDQUFDTyxRQUFRLENBQUNqQjtRQUMvQyxNQUFNa0Isc0JBQXNCRixpQkFBaUJHLE1BQU0sR0FBRztRQUV0RCxPQUFPRCxzQkFBc0JmLGtCQUFrQmlCLFNBQVMsR0FBRztJQUMvRDtJQUVtQkMsVUFBZ0I7UUFDL0IsTUFBTUMsaUJBQWlCLElBQUksQ0FBQ0MsV0FBVyxDQUFDckI7UUFDeENvQixlQUFlRSxlQUFlLENBQUM7UUFDL0IsSUFBSSxDQUFDQyxXQUFXLENBQUNIO0lBQ3JCO0lBRW1CSSxtQkFBbUJDLE1BQXFCLEVBQVE7UUFDL0QsSUFBSSxDQUFDRixXQUFXLENBQUM7UUFDakIsSUFBSSxDQUFDRyxlQUFlLENBQUM7SUFDekI7SUFFbUJDLG9CQUEwQjtRQUN6QyxJQUFJLENBQUNKLFdBQVcsQ0FBQztRQUNqQixJQUFJLENBQUNHLGVBQWUsQ0FBQztJQUN6QjtBQUNKO0FBdENhdEIsY0FDY3dCLGFBQXdEO0lBQzNFQyxZQUFZO0lBQ1pDLFVBQVU3QixrQkFBa0I4QixRQUFRO0lBQ3BDNUI7SUFDQTZCLGNBQWM7QUFDbEIifQ==