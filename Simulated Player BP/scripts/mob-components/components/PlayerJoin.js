import { ItemStack } from "@minecraft/server";
import V3 from "../../helpers/vectors/V3.js";
import { MobComponentPlayer } from "../AbstractMobComponent.js";
import { CustomEvents } from "../../utils/CustomEvents.js";
import { EntityStore } from "../../store/EntityStore.js";
class PlayerJoin extends MobComponentPlayer {
    onJoin() {
        const player = this.entity;
        const isInitialized = EntityStore.get(player, "PlayerInitialized");
        if (!isInitialized) this.initialize(player);
        CustomEvents.emit("PlayerJoined", player);
    }
    initialize(player) {
        const toolItem = new ItemStack("spui:admin_tool", 1);
        const location = V3.fromEntity(player);
        try {
            const bookItem = new ItemStack("simulated:onboarding_book_item", 1);
            location.dimension.spawnItem(bookItem, location);
        } catch { /* onboarding book item is not defined in this addon */ }
        location.dimension.spawnItem(toolItem, location);
        EntityStore.set(player, "PlayerInitialized", true);
    }
    constructor(entity){
        super(entity, 5);
        this.onJoin();
    }
}
export { PlayerJoin as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIlBsYXllckpvaW4udHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRW50aXR5LCBJdGVtU3RhY2ssIFBsYXllciB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5pbXBvcnQgVjMgZnJvbSBcIkhlbHBlcnMvVmVjdG9ycy9WM1wiO1xyXG5pbXBvcnQgeyBNb2JDb21wb25lbnRQbGF5ZXIgfSBmcm9tIFwiLi4vQWJzdHJhY3RNb2JDb21wb25lbnRcIjtcclxuXHJcbmV4cG9ydCBkZWZhdWx0IGNsYXNzIFBsYXllckpvaW4gZXh0ZW5kcyBNb2JDb21wb25lbnRQbGF5ZXIge1xyXG4gICAgcHVibGljIGNvbnN0cnVjdG9yKGVudGl0eTogRW50aXR5KSB7XHJcbiAgICAgICAgc3VwZXIoZW50aXR5LCA1KTtcclxuICAgICAgICB0aGlzLm9uSm9pbigpO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgb25Kb2luKCkge1xyXG4gICAgICAgIGNvbnN0IHBsYXllciA9IHRoaXMuZW50aXR5IGFzIFBsYXllcjtcclxuICAgICAgICBjb25zdCBpc0luaXRpYWxpemVkID0gRW50aXR5U3RvcmUuZ2V0KHBsYXllciwgXCJQbGF5ZXJJbml0aWFsaXplZFwiKTtcclxuICAgICAgICBpZiAoIWlzSW5pdGlhbGl6ZWQpIHRoaXMuaW5pdGlhbGl6ZShwbGF5ZXIpO1xyXG4gICAgICAgIEN1c3RvbUV2ZW50cy5lbWl0KFwiUGxheWVySm9pbmVkXCIsIHBsYXllcik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBpbml0aWFsaXplKHBsYXllcjogUGxheWVyKSB7XHJcbiAgICAgICAgY29uc3QgYm9va0l0ZW0gPSBuZXcgSXRlbVN0YWNrKFwiZ20xX3NreTpvbmJvYXJkaW5nX2Jvb2tfaXRlbVwiLCAxKTtcclxuICAgICAgICBjb25zdCB0b29sSXRlbSA9IG5ldyBJdGVtU3RhY2soXCJnbTFfc2t5OmFkbWluX3Rvb2xcIiwgMSk7XHJcbiAgICAgICAgY29uc3QgbG9jYXRpb24gPSBWMy5mcm9tRW50aXR5KHBsYXllcik7XHJcbiAgICAgICAgbG9jYXRpb24uZGltZW5zaW9uIS5zcGF3bkl0ZW0oYm9va0l0ZW0sIGxvY2F0aW9uKTtcclxuICAgICAgICBsb2NhdGlvbi5kaW1lbnNpb24hLnNwYXduSXRlbSh0b29sSXRlbSwgbG9jYXRpb24pO1xyXG4gICAgICAgIEVudGl0eVN0b3JlLnNldChwbGF5ZXIsIFwiUGxheWVySW5pdGlhbGl6ZWRcIiwgdHJ1ZSk7XHJcbiAgICB9XHJcbn1cclxuIl0sIm5hbWVzIjpbIkl0ZW1TdGFjayIsIlYzIiwiTW9iQ29tcG9uZW50UGxheWVyIiwiUGxheWVySm9pbiIsIm9uSm9pbiIsInBsYXllciIsImVudGl0eSIsImlzSW5pdGlhbGl6ZWQiLCJFbnRpdHlTdG9yZSIsImdldCIsImluaXRpYWxpemUiLCJDdXN0b21FdmVudHMiLCJlbWl0IiwiYm9va0l0ZW0iLCJ0b29sSXRlbSIsImxvY2F0aW9uIiwiZnJvbUVudGl0eSIsImRpbWVuc2lvbiIsInNwYXduSXRlbSIsInNldCJdLCJtYXBwaW5ncyI6IkFBQUEsU0FBaUJBLFNBQVMsUUFBZ0Isb0JBQW9CO0FBQzlELE9BQU9DLFFBQVEscUJBQXFCO0FBQ3BDLFNBQVNDLGtCQUFrQixRQUFRLDBCQUEwQjtBQUU5QyxNQUFNQyxtQkFBbUJEO0lBTTVCRSxTQUFTO1FBQ2IsTUFBTUMsU0FBUyxJQUFJLENBQUNDLE1BQU07UUFDMUIsTUFBTUMsZ0JBQWdCQyxZQUFZQyxHQUFHLENBQUNKLFFBQVE7UUFDOUMsSUFBSSxDQUFDRSxlQUFlLElBQUksQ0FBQ0csVUFBVSxDQUFDTDtRQUNwQ00sYUFBYUMsSUFBSSxDQUFDLGdCQUFnQlA7SUFDdEM7SUFFUUssV0FBV0wsTUFBYyxFQUFFO1FBQy9CLE1BQU1RLFdBQVcsSUFBSWIsVUFBVSxnQ0FBZ0M7UUFDL0QsTUFBTWMsV0FBVyxJQUFJZCxVQUFVLHNCQUFzQjtRQUNyRCxNQUFNZSxXQUFXZCxHQUFHZSxVQUFVLENBQUNYO1FBQy9CVSxTQUFTRSxTQUFTLENBQUVDLFNBQVMsQ0FBQ0wsVUFBVUU7UUFDeENBLFNBQVNFLFNBQVMsQ0FBRUMsU0FBUyxDQUFDSixVQUFVQztRQUN4Q1AsWUFBWVcsR0FBRyxDQUFDZCxRQUFRLHFCQUFxQjtJQUNqRDtJQW5CQSxZQUFtQkMsTUFBYyxDQUFFO1FBQy9CLEtBQUssQ0FBQ0EsUUFBUTtRQUNkLElBQUksQ0FBQ0YsTUFBTTtJQUNmO0FBaUJKO0FBckJBLFNBQXFCRCx3QkFxQnBCIn0=