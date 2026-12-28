import { TicksPerSecond } from "@minecraft/server";
import SPBData from "../../data/SPBData.js";
import { MobComponentPlayer } from "../AbstractMobComponent.js";
import { BroadcastUtil } from "../../utils/BroadcastUtil.js";
import { EntityStore } from "../../store/EntityStore.js";
class PlayerTooltipComponent extends MobComponentPlayer {
    process() {
        if (EntityStore.get(this.entity, "hasInteractedWithAIP")) return;
        if (!this.isCurrentTickNth(PlayerTooltipComponent.distanceCheckInterval)) return;
        if (!this.hasAIPsNearby()) return;
        const key = "tooltip.simulated:interact";
        const message = {
            rawtext: [
                {
                    translate: key
                }
            ]
        };
        BroadcastUtil.actionbar(message, [
            this.entity
        ]);
    }
    hasAIPsNearby() {
        if (this.entity.dimension !== overworld) return false;
        const nearbyAIPs = overworld.getEntities({
            type: "simulated:aip",
            location: this.entity.location,
            maxDistance: SPBData.DistanceForOnboardingTooltip
        });
        if (nearbyAIPs.length === 0) return false;
        return true;
    }
    onEntityInteract(event) {
        if (EntityStore.get(this.entity, "hasInteractedWithAIP")) return;
        if (event.player.id !== this.entity.id) return;
        if (event.target.typeId !== "simulated:aip") return;
        EntityStore.set(this.entity, "hasInteractedWithAIP", true);
    }
    constructor(entity){
        super(entity, 1);
        this.onWorldEvent("WorldAfterEvents", "playerInteractWithEntity", this.onEntityInteract.bind(this));
    }
}
PlayerTooltipComponent.distanceCheckInterval = 1 * TicksPerSecond;
export { PlayerTooltipComponent as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIlBsYXllclRvb2x0aXBDb21wb25lbnQudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRW50aXR5LCBQbGF5ZXJJbnRlcmFjdFdpdGhFbnRpdHlBZnRlckV2ZW50LCBSYXdNZXNzYWdlLCBUaWNrc1BlclNlY29uZCB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5pbXBvcnQgQUlQRGF0YSBmcm9tIFwiRGF0YS9BSVBEYXRhXCI7XHJcbmltcG9ydCB7IE1vYkNvbXBvbmVudFBsYXllciB9IGZyb20gXCJNb2JDb21wb25lbnRzL0Fic3RyYWN0TW9iQ29tcG9uZW50XCI7XHJcblxyXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBQbGF5ZXJUb29sdGlwQ29tcG9uZW50IGV4dGVuZHMgTW9iQ29tcG9uZW50UGxheWVyIHtcclxuICAgIHByaXZhdGUgc3RhdGljIHJlYWRvbmx5IGRpc3RhbmNlQ2hlY2tJbnRlcnZhbCA9IDEgKiBUaWNrc1BlclNlY29uZDtcclxuXHJcbiAgICBwdWJsaWMgY29uc3RydWN0b3IoZW50aXR5OiBFbnRpdHkpIHtcclxuICAgICAgICBzdXBlcihlbnRpdHksIDEpO1xyXG5cclxuICAgICAgICB0aGlzLm9uV29ybGRFdmVudChcIldvcmxkQWZ0ZXJFdmVudHNcIiwgXCJwbGF5ZXJJbnRlcmFjdFdpdGhFbnRpdHlcIiwgdGhpcy5vbkVudGl0eUludGVyYWN0LmJpbmQodGhpcykpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBwcm9jZXNzKCk6IHZvaWQge1xyXG4gICAgICAgIGlmIChFbnRpdHlTdG9yZS5nZXQodGhpcy5lbnRpdHksIFwiaGFzSW50ZXJhY3RlZFdpdGhBSVBcIikpIHJldHVybjtcclxuXHJcbiAgICAgICAgaWYgKCF0aGlzLmlzQ3VycmVudFRpY2tOdGgoUGxheWVyVG9vbHRpcENvbXBvbmVudC5kaXN0YW5jZUNoZWNrSW50ZXJ2YWwpKSByZXR1cm47XHJcblxyXG4gICAgICAgIGlmICghdGhpcy5oYXNBSVBzTmVhcmJ5KCkpIHJldHVybjtcclxuXHJcbiAgICAgICAgY29uc3Qga2V5ID0gXCJ0b29sdGlwLmdtMV9za3k6aW50ZXJhY3RcIjtcclxuICAgICAgICBjb25zdCBtZXNzYWdlID0geyByYXd0ZXh0OiBbeyB0cmFuc2xhdGU6IGtleSB9XSB9IGFzIFJhd01lc3NhZ2U7XHJcbiAgICAgICAgQnJvYWRjYXN0VXRpbC5hY3Rpb25iYXIobWVzc2FnZSwgW3RoaXMuZW50aXR5XSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBoYXNBSVBzTmVhcmJ5KCk6IGJvb2xlYW4ge1xyXG4gICAgICAgIGlmICh0aGlzLmVudGl0eS5kaW1lbnNpb24gIT09IG92ZXJ3b3JsZCkgcmV0dXJuIGZhbHNlO1xyXG5cclxuICAgICAgICBjb25zdCBuZWFyYnlBSVBzID0gb3ZlcndvcmxkLmdldEVudGl0aWVzKHtcclxuICAgICAgICAgICAgdHlwZTogXCJnbTFfc2t5OmFpcFwiLFxyXG4gICAgICAgICAgICBsb2NhdGlvbjogdGhpcy5lbnRpdHkubG9jYXRpb24sXHJcbiAgICAgICAgICAgIG1heERpc3RhbmNlOiBBSVBEYXRhLkRpc3RhbmNlRm9yT25ib2FyZGluZ1Rvb2x0aXAsXHJcbiAgICAgICAgfSk7XHJcblxyXG4gICAgICAgIGlmIChuZWFyYnlBSVBzLmxlbmd0aCA9PT0gMCkgcmV0dXJuIGZhbHNlO1xyXG5cclxuICAgICAgICByZXR1cm4gdHJ1ZTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIG9uRW50aXR5SW50ZXJhY3QoZXZlbnQ6IFBsYXllckludGVyYWN0V2l0aEVudGl0eUFmdGVyRXZlbnQpOiB2b2lkIHtcclxuICAgICAgICBpZiAoRW50aXR5U3RvcmUuZ2V0KHRoaXMuZW50aXR5LCBcImhhc0ludGVyYWN0ZWRXaXRoQUlQXCIpKSByZXR1cm47XHJcblxyXG4gICAgICAgIGlmIChldmVudC5wbGF5ZXIuaWQgIT09IHRoaXMuZW50aXR5LmlkKSByZXR1cm47XHJcbiAgICAgICAgaWYgKGV2ZW50LnRhcmdldC50eXBlSWQgIT09IFwiZ20xX3NreTphaXBcIikgcmV0dXJuO1xyXG5cclxuICAgICAgICBFbnRpdHlTdG9yZS5zZXQodGhpcy5lbnRpdHksIFwiaGFzSW50ZXJhY3RlZFdpdGhBSVBcIiwgdHJ1ZSk7XHJcbiAgICB9XHJcbn1cclxuIl0sIm5hbWVzIjpbIlRpY2tzUGVyU2Vjb25kIiwiQUlQRGF0YSIsIk1vYkNvbXBvbmVudFBsYXllciIsIlBsYXllclRvb2x0aXBDb21wb25lbnQiLCJwcm9jZXNzIiwiRW50aXR5U3RvcmUiLCJnZXQiLCJlbnRpdHkiLCJpc0N1cnJlbnRUaWNrTnRoIiwiZGlzdGFuY2VDaGVja0ludGVydmFsIiwiaGFzQUlQc05lYXJieSIsImtleSIsIm1lc3NhZ2UiLCJyYXd0ZXh0IiwidHJhbnNsYXRlIiwiQnJvYWRjYXN0VXRpbCIsImFjdGlvbmJhciIsImRpbWVuc2lvbiIsIm92ZXJ3b3JsZCIsIm5lYXJieUFJUHMiLCJnZXRFbnRpdGllcyIsInR5cGUiLCJsb2NhdGlvbiIsIm1heERpc3RhbmNlIiwiRGlzdGFuY2VGb3JPbmJvYXJkaW5nVG9vbHRpcCIsImxlbmd0aCIsIm9uRW50aXR5SW50ZXJhY3QiLCJldmVudCIsInBsYXllciIsImlkIiwidGFyZ2V0IiwidHlwZUlkIiwic2V0Iiwib25Xb3JsZEV2ZW50IiwiYmluZCJdLCJtYXBwaW5ncyI6IkFBQUEsU0FBaUVBLGNBQWMsUUFBUSxvQkFBb0I7QUFDM0csT0FBT0MsYUFBYSxlQUFlO0FBQ25DLFNBQVNDLGtCQUFrQixRQUFRLHFDQUFxQztBQUV6RCxNQUFNQywrQkFBK0JEO0lBU3pDRSxVQUFnQjtRQUNuQixJQUFJQyxZQUFZQyxHQUFHLENBQUMsSUFBSSxDQUFDQyxNQUFNLEVBQUUseUJBQXlCO1FBRTFELElBQUksQ0FBQyxJQUFJLENBQUNDLGdCQUFnQixDQUFDTCx1QkFBdUJNLHFCQUFxQixHQUFHO1FBRTFFLElBQUksQ0FBQyxJQUFJLENBQUNDLGFBQWEsSUFBSTtRQUUzQixNQUFNQyxNQUFNO1FBQ1osTUFBTUMsVUFBVTtZQUFFQyxTQUFTO2dCQUFDO29CQUFFQyxXQUFXSDtnQkFBSTthQUFFO1FBQUM7UUFDaERJLGNBQWNDLFNBQVMsQ0FBQ0osU0FBUztZQUFDLElBQUksQ0FBQ0wsTUFBTTtTQUFDO0lBQ2xEO0lBRVFHLGdCQUF5QjtRQUM3QixJQUFJLElBQUksQ0FBQ0gsTUFBTSxDQUFDVSxTQUFTLEtBQUtDLFdBQVcsT0FBTztRQUVoRCxNQUFNQyxhQUFhRCxVQUFVRSxXQUFXLENBQUM7WUFDckNDLE1BQU07WUFDTkMsVUFBVSxJQUFJLENBQUNmLE1BQU0sQ0FBQ2UsUUFBUTtZQUM5QkMsYUFBYXRCLFFBQVF1Qiw0QkFBNEI7UUFDckQ7UUFFQSxJQUFJTCxXQUFXTSxNQUFNLEtBQUssR0FBRyxPQUFPO1FBRXBDLE9BQU87SUFDWDtJQUVRQyxpQkFBaUJDLEtBQXlDLEVBQVE7UUFDdEUsSUFBSXRCLFlBQVlDLEdBQUcsQ0FBQyxJQUFJLENBQUNDLE1BQU0sRUFBRSx5QkFBeUI7UUFFMUQsSUFBSW9CLE1BQU1DLE1BQU0sQ0FBQ0MsRUFBRSxLQUFLLElBQUksQ0FBQ3RCLE1BQU0sQ0FBQ3NCLEVBQUUsRUFBRTtRQUN4QyxJQUFJRixNQUFNRyxNQUFNLENBQUNDLE1BQU0sS0FBSyxlQUFlO1FBRTNDMUIsWUFBWTJCLEdBQUcsQ0FBQyxJQUFJLENBQUN6QixNQUFNLEVBQUUsd0JBQXdCO0lBQ3pEO0lBdkNBLFlBQW1CQSxNQUFjLENBQUU7UUFDL0IsS0FBSyxDQUFDQSxRQUFRO1FBRWQsSUFBSSxDQUFDMEIsWUFBWSxDQUFDLG9CQUFvQiw0QkFBNEIsSUFBSSxDQUFDUCxnQkFBZ0IsQ0FBQ1EsSUFBSSxDQUFDLElBQUk7SUFDckc7QUFvQ0o7QUEzQ3FCL0IsdUJBQ09NLHdCQUF3QixJQUFJVDtBQUR4RCxTQUFxQkcsb0NBMkNwQiJ9