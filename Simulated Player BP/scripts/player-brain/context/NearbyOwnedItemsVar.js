import { TicksPerSecond } from "@minecraft/server";
import PickupRoutineData from "../../data/player-brain/routines/PickupRoutineData.js";
import EntityContextVar from "../../state-skeleton/EntityContextVar.js";
export class NearbyOwnedItemsVar extends EntityContextVar {
    computeValue() {
        const ownerTag = `spui:owner.${this.entity.nameTag}`;
        return this.entity.dimension.getEntities({
            location: this.entity.location,
            type: "minecraft:item",
            maxDistance: PickupRoutineData.ItemSearchRadius,
            tags: [
                ownerTag
            ]
        });
    }
    constructor(...args){
        super(...args);
        this.invalidationDuration = 0.5 * TicksPerSecond;
        this.isLazy = true;
    }
}
NearbyOwnedItemsVar.identifier = "nearby_owned_items";

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIk5lYXJieU93bmVkSXRlbXNWYXIudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRW50aXR5LCBUaWNrc1BlclNlY29uZCB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5pbXBvcnQgUGlja3VwUm91dGluZURhdGEgZnJvbSBcIkRhdGEvQmlnQnJhaW4vUm91dGluZXMvUGlja3VwUm91dGluZURhdGFcIjtcclxuaW1wb3J0IEVudGl0eUNvbnRleHRWYXIgZnJvbSBcIlN0YXRlU2tlbGV0b24vRW50aXR5Q29udGV4dFZhclwiO1xyXG5cclxuZXhwb3J0IGNsYXNzIE5lYXJieU93bmVkSXRlbXNWYXIgZXh0ZW5kcyBFbnRpdHlDb250ZXh0VmFyPEVudGl0eVtdPiB7XHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IGlkZW50aWZpZXIgPSBcIm5lYXJieV9vd25lZF9pdGVtc1wiO1xyXG5cclxuICAgIHByb3RlY3RlZCByZWFkb25seSBpbnZhbGlkYXRpb25EdXJhdGlvbiA9IDAuNSAqIFRpY2tzUGVyU2Vjb25kO1xyXG4gICAgcHJvdGVjdGVkIHJlYWRvbmx5IGlzTGF6eSA9IHRydWU7XHJcblxyXG4gICAgcHJvdGVjdGVkIGNvbXB1dGVWYWx1ZSgpOiBFbnRpdHlbXSB7XHJcbiAgICAgICAgY29uc3Qgb3duZXJUYWcgPSBgZ20xX3NreTpvd25lci4ke3RoaXMuZW50aXR5Lm5hbWVUYWd9YDtcclxuXHJcbiAgICAgICAgcmV0dXJuIHRoaXMuZW50aXR5LmRpbWVuc2lvbi5nZXRFbnRpdGllcyh7XHJcbiAgICAgICAgICAgIGxvY2F0aW9uOiB0aGlzLmVudGl0eS5sb2NhdGlvbixcclxuICAgICAgICAgICAgdHlwZTogXCJtaW5lY3JhZnQ6aXRlbVwiLFxyXG4gICAgICAgICAgICBtYXhEaXN0YW5jZTogUGlja3VwUm91dGluZURhdGEuSXRlbVNlYXJjaFJhZGl1cyxcclxuICAgICAgICAgICAgdGFnczogW293bmVyVGFnXSxcclxuICAgICAgICB9KTtcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsiVGlja3NQZXJTZWNvbmQiLCJQaWNrdXBSb3V0aW5lRGF0YSIsIkVudGl0eUNvbnRleHRWYXIiLCJOZWFyYnlPd25lZEl0ZW1zVmFyIiwiY29tcHV0ZVZhbHVlIiwib3duZXJUYWciLCJlbnRpdHkiLCJuYW1lVGFnIiwiZGltZW5zaW9uIiwiZ2V0RW50aXRpZXMiLCJsb2NhdGlvbiIsInR5cGUiLCJtYXhEaXN0YW5jZSIsIkl0ZW1TZWFyY2hSYWRpdXMiLCJ0YWdzIiwiaW52YWxpZGF0aW9uRHVyYXRpb24iLCJpc0xhenkiLCJpZGVudGlmaWVyIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFpQkEsY0FBYyxRQUFRLG9CQUFvQjtBQUMzRCxPQUFPQyx1QkFBdUIsMkNBQTJDO0FBQ3pFLE9BQU9DLHNCQUFzQixpQ0FBaUM7QUFFOUQsT0FBTyxNQUFNQyw0QkFBNEJEO0lBTTNCRSxlQUF5QjtRQUMvQixNQUFNQyxXQUFXLENBQUMsY0FBYyxFQUFFLElBQUksQ0FBQ0MsTUFBTSxDQUFDQyxPQUFPLENBQUMsQ0FBQztRQUV2RCxPQUFPLElBQUksQ0FBQ0QsTUFBTSxDQUFDRSxTQUFTLENBQUNDLFdBQVcsQ0FBQztZQUNyQ0MsVUFBVSxJQUFJLENBQUNKLE1BQU0sQ0FBQ0ksUUFBUTtZQUM5QkMsTUFBTTtZQUNOQyxhQUFhWCxrQkFBa0JZLGdCQUFnQjtZQUMvQ0MsTUFBTTtnQkFBQ1Q7YUFBUztRQUNwQjtJQUNKOzs7YUFabUJVLHVCQUF1QixNQUFNZjthQUM3QmdCLFNBQVM7O0FBWWhDO0FBaEJhYixvQkFDY2MsYUFBYSJ9