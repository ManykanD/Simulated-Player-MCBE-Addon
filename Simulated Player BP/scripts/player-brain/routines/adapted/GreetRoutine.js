import { NearestPlayerInLineOfSightVar } from "../../context/NearestPlayerInLineOfSightVar.js";
import { EntityStore } from "../../../store/EntityStore.js";
import { NearestPlayerVar } from "../../context/NearestPlayerVar.js";
import { PathToPlayerProcedure } from "../../procedures/PathToPlayerProcedure.js";
import { EmoteStep } from "../../steps/EmoteStep.js";
import GreetRoutineData from "../../../data/player-brain/routines/GreetRoutineData.js";
import { Routine } from "../../Routine.js";
const registry = [
    EmoteStep,
    PathToPlayerProcedure
];
export class GreetRoutine extends Routine {
    computeScore() {
        // Hold only while the greet is actually running and not stalled.
        // AI Players releases when the path completes. A stalled path must
        // not keep this selected forever.
        if (this.currentSubstate !== null && this.activeTicks < GreetRoutine.GREET_TIMEOUT_TICKS) {
            return GreetRoutineData.BaseScore;
        }
        if (this.activeTicks >= GreetRoutine.GREET_TIMEOUT_TICKS) this.currentSubstate = null;
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return 0;
        if (this.isNearPlayer(player)) {
            return this.wantsToGreetPlayer && this.isWithinGreetRangeOfPlayer(player) ? GreetRoutineData.BaseScore : 0;
        }
        if (!this.wantsToGreetPlayer) return 0;
        const msSinceNearPlayer = Date.now() - this.lastNearPlayerTimestamp;
        if (msSinceNearPlayer < GreetRoutineData.MinDurationBeforeVisit) {
            return 0;
        }
        //Wants to visit player
        return GreetRoutineData.BaseScore;
    }
    isNearPlayer(player) {
        return player.distance <= GreetRoutineData.NearRadius;
    }
    isWithinGreetRangeOfPlayer(player) {
        return player.distance <= GreetRoutineData.GreetRadius;
    }
    updateDesireToGreet() {
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return;
        const currentTimestamp = Date.now();
        if (this.isNearPlayer(player)) {
            this.lastNearPlayerTimestamp = currentTimestamp;
            EntityStore.set(this.context.entity, "lastNearPlayerTimestamp", currentTimestamp);
            return;
        }
        const msSinceNearPlayer = currentTimestamp - this.lastNearPlayerTimestamp;
        if (msSinceNearPlayer >= GreetRoutineData.MinDurationBeforeCanGreet) {
            this.wantsToGreetPlayer = true;
        }
    }
    onActiveTick() {
        if (this.activeTicks >= GreetRoutine.GREET_TIMEOUT_TICKS) {
            this.finishGreet();
            return;
        }
        this.updateDesireToGreet();
        if (this.currentSubstate?.is(PathToPlayerProcedure)) {
            this.whilePathing();
        } else if (this.currentSubstate?.is(EmoteStep)) {
            this.lookAtPlayer();
        }
    }
    onInactiveTick() {
        this.updateDesireToGreet();
    }
    onEnter() {
        this.timeoutDuration = 0;
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return;
        const isInLineOfSight = this.context.getValue(NearestPlayerInLineOfSightVar);
        if (this.isWithinGreetRangeOfPlayer(player) && isInLineOfSight) {
            this.startGreetEmote();
        } else {
            this.startPathingToPlayer();
        }
    }
    startPathingToPlayer() {
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return;
        const pathToPlayer = this.getSubstate(PathToPlayerProcedure);
        pathToPlayer.setPlayer(player.entity);
        pathToPlayer.setWithinRadius(GreetRoutineData.GreetRadius);
        pathToPlayer.setShouldSprint(true);
        this.setSubstate(pathToPlayer);
    }
    startGreetEmote() {
        const emoteStep = this.getSubstate(EmoteStep);
        emoteStep.setEmoteIndex(GreetRoutineData.WaveEmoteIndex);
        this.setSubstate(emoteStep);
    }
    onSubstateComplete(state) {
        if (state.is(PathToPlayerProcedure)) {
            this.startGreetEmote();
        } else if (state.is(EmoteStep)) {
            this.wantsToGreetPlayer = false;
            this.broadcastSignal("onComplete");
            this.setSubstate(null);
        }
    }
    onSubstateFailure(_state) {
        // Greeting is optional. Stop it quietly instead of logging a failure.
        this.finishGreet();
    }
    finishGreet() {
        this.wantsToGreetPlayer = false;
        if (this.currentSubstate) this.setSubstate(null);
        this.broadcastSignal("onComplete");
    }
    whilePathing() {
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return;
        if (!this.isWithinGreetRangeOfPlayer(player)) return;
        const isInLineOfSight = this.context.getValue(NearestPlayerInLineOfSightVar);
        if (isInLineOfSight) {
            this.startGreetEmote();
        }
    }
    lookAtPlayer() {
        const player = this.context.getValue(NearestPlayerVar);
        if (!player) return;
        this.context.lookAt(player.entity.getHeadLocation?.() ?? player.entity.location);
    }
    constructor(...args){
        super(...args);
        this.lastNearPlayerTimestamp = EntityStore.get(this.context.entity, "lastNearPlayerTimestamp") || Date.now();
        this.wantsToGreetPlayer = true //True from the start to immediately trigger a greet on spawn
        ;
    }
}
GreetRoutine.GREET_TIMEOUT_TICKS = 15 * 20;
GreetRoutine.definition = {
    identifier: "routine:greet",
    priority: GreetRoutineData.Priority,
    registry,
    initialState: null
};

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkdyZWV0Um91dGluZS50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBOZWFyZXN0UGxheWVySW5MaW5lT2ZTaWdodFZhciB9IGZyb20gXCJCaWdCcmFpbi9Db250ZXh0L05lYXJlc3RQbGF5ZXJJbkxpbmVPZlNpZ2h0VmFyXCI7XHJcbmltcG9ydCB7IE5lYXJlc3RQbGF5ZXJDb250ZXh0LCBOZWFyZXN0UGxheWVyVmFyIH0gZnJvbSBcIkJpZ0JyYWluL0NvbnRleHQvTmVhcmVzdFBsYXllclZhclwiO1xyXG5pbXBvcnQgeyBQYXRoVG9QbGF5ZXJQcm9jZWR1cmUgfSBmcm9tIFwiQmlnQnJhaW4vUHJvY2VkdXJlcy9QYXRoVG9QbGF5ZXJQcm9jZWR1cmVcIjtcclxuaW1wb3J0IHsgRW1vdGVTdGVwIH0gZnJvbSBcIkJpZ0JyYWluL1N0ZXBzL0Vtb3RlU3RlcFwiO1xyXG5pbXBvcnQgR3JlZXRSb3V0aW5lRGF0YSBmcm9tIFwiRGF0YS9CaWdCcmFpbi9Sb3V0aW5lcy9HcmVldFJvdXRpbmVEYXRhXCI7XHJcbmltcG9ydCBBYnN0cmFjdFN0YXRlIGZyb20gXCJTdGF0ZVNrZWxldG9uL1N0YXRlcy9BYnN0cmFjdFN0YXRlXCI7XHJcbmltcG9ydCBDb21wb3NpdGVTdGF0ZSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9TdGF0ZXMvQ29tcG9zaXRlU3RhdGVcIjtcclxuaW1wb3J0IHR5cGUgeyBDb21wb3NpdGVTdGF0ZURlZmluaXRpb24gfSBmcm9tIFwiU3RhdGVTa2VsZXRvbi9UeXBlc1wiO1xyXG5cclxuY29uc3QgcmVnaXN0cnkgPSBbRW1vdGVTdGVwLCBQYXRoVG9QbGF5ZXJQcm9jZWR1cmVdIGFzIGNvbnN0O1xyXG5cclxuZXhwb3J0IGNsYXNzIEdyZWV0Um91dGluZSBleHRlbmRzIENvbXBvc2l0ZVN0YXRlPHR5cGVvZiByZWdpc3RyeT4ge1xyXG4gICAgcHVibGljIHN0YXRpYyByZWFkb25seSBkZWZpbml0aW9uOiBDb21wb3NpdGVTdGF0ZURlZmluaXRpb248dHlwZW9mIHJlZ2lzdHJ5PiA9IHtcclxuICAgICAgICBpZGVudGlmaWVyOiBcInJvdXRpbmU6Z3JlZXRcIixcclxuICAgICAgICBwcmlvcml0eTogR3JlZXRSb3V0aW5lRGF0YS5Qcmlvcml0eSxcclxuICAgICAgICByZWdpc3RyeSxcclxuICAgICAgICBpbml0aWFsU3RhdGU6IG51bGwsXHJcbiAgICB9O1xyXG5cclxuICAgIHByaXZhdGUgbGFzdE5lYXJQbGF5ZXJUaW1lc3RhbXAgPSBFbnRpdHlTdG9yZS5nZXQodGhpcy5jb250ZXh0LmVudGl0eSwgXCJsYXN0TmVhclBsYXllclRpbWVzdGFtcFwiKSB8fCBEYXRlLm5vdygpO1xyXG4gICAgcHJpdmF0ZSB3YW50c1RvR3JlZXRQbGF5ZXIgPSB0cnVlOyAvL1RydWUgZnJvbSB0aGUgc3RhcnQgdG8gaW1tZWRpYXRlbHkgdHJpZ2dlciBhIGdyZWV0IG9uIHNwYXduXHJcblxyXG4gICAgcHVibGljIG92ZXJyaWRlIGNvbXB1dGVTY29yZSgpOiBudW1iZXIge1xyXG4gICAgICAgIC8vIEtlZXAgdGhpcyByb3V0aW5lIHNlbGVjdGVkIHdoaWxlIGl0IGlzIHJ1bm5pbmdcclxuICAgICAgICBpZiAodGhpcy5jdXJyZW50U3Vic3RhdGUgIT09IG51bGwpIHtcclxuICAgICAgICAgICAgcmV0dXJuIEdyZWV0Um91dGluZURhdGEuQmFzZVNjb3JlO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgY29uc3QgcGxheWVyID0gdGhpcy5jb250ZXh0LmdldFZhbHVlKE5lYXJlc3RQbGF5ZXJWYXIpO1xyXG4gICAgICAgIGlmICghcGxheWVyKSByZXR1cm4gMDtcclxuXHJcbiAgICAgICAgaWYgKHRoaXMuaXNOZWFyUGxheWVyKHBsYXllcikpIHtcclxuICAgICAgICAgICAgcmV0dXJuIHRoaXMud2FudHNUb0dyZWV0UGxheWVyICYmIHRoaXMuaXNXaXRoaW5HcmVldFJhbmdlT2ZQbGF5ZXIocGxheWVyKSA/IEdyZWV0Um91dGluZURhdGEuQmFzZVNjb3JlIDogMDtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIGlmICghdGhpcy53YW50c1RvR3JlZXRQbGF5ZXIpIHJldHVybiAwO1xyXG5cclxuICAgICAgICBjb25zdCBtc1NpbmNlTmVhclBsYXllciA9IERhdGUubm93KCkgLSB0aGlzLmxhc3ROZWFyUGxheWVyVGltZXN0YW1wO1xyXG5cclxuICAgICAgICBpZiAobXNTaW5jZU5lYXJQbGF5ZXIgPCBHcmVldFJvdXRpbmVEYXRhLk1pbkR1cmF0aW9uQmVmb3JlVmlzaXQpIHtcclxuICAgICAgICAgICAgcmV0dXJuIDA7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICAvL1dhbnRzIHRvIHZpc2l0IHBsYXllclxyXG4gICAgICAgIHJldHVybiBHcmVldFJvdXRpbmVEYXRhLkJhc2VTY29yZTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIGlzTmVhclBsYXllcihwbGF5ZXI6IE5lYXJlc3RQbGF5ZXJDb250ZXh0KTogYm9vbGVhbiB7XHJcbiAgICAgICAgcmV0dXJuIHBsYXllci5kaXN0YW5jZSA8PSBHcmVldFJvdXRpbmVEYXRhLk5lYXJSYWRpdXM7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBpc1dpdGhpbkdyZWV0UmFuZ2VPZlBsYXllcihwbGF5ZXI6IE5lYXJlc3RQbGF5ZXJDb250ZXh0KTogYm9vbGVhbiB7XHJcbiAgICAgICAgcmV0dXJuIHBsYXllci5kaXN0YW5jZSA8PSBHcmVldFJvdXRpbmVEYXRhLkdyZWV0UmFkaXVzO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgdXBkYXRlRGVzaXJlVG9HcmVldCgpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBwbGF5ZXIgPSB0aGlzLmNvbnRleHQuZ2V0VmFsdWUoTmVhcmVzdFBsYXllclZhcik7XHJcbiAgICAgICAgaWYgKCFwbGF5ZXIpIHJldHVybjtcclxuXHJcbiAgICAgICAgY29uc3QgY3VycmVudFRpbWVzdGFtcCA9IERhdGUubm93KCk7XHJcbiAgICAgICAgaWYgKHRoaXMuaXNOZWFyUGxheWVyKHBsYXllcikpIHtcclxuICAgICAgICAgICAgdGhpcy5sYXN0TmVhclBsYXllclRpbWVzdGFtcCA9IGN1cnJlbnRUaW1lc3RhbXA7XHJcbiAgICAgICAgICAgIEVudGl0eVN0b3JlLnNldCh0aGlzLmNvbnRleHQuZW50aXR5LCBcImxhc3ROZWFyUGxheWVyVGltZXN0YW1wXCIsIGN1cnJlbnRUaW1lc3RhbXApO1xyXG4gICAgICAgICAgICByZXR1cm47XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBjb25zdCBtc1NpbmNlTmVhclBsYXllciA9IGN1cnJlbnRUaW1lc3RhbXAgLSB0aGlzLmxhc3ROZWFyUGxheWVyVGltZXN0YW1wO1xyXG4gICAgICAgIGlmIChtc1NpbmNlTmVhclBsYXllciA+PSBHcmVldFJvdXRpbmVEYXRhLk1pbkR1cmF0aW9uQmVmb3JlQ2FuR3JlZXQpIHtcclxuICAgICAgICAgICAgdGhpcy53YW50c1RvR3JlZXRQbGF5ZXIgPSB0cnVlO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25BY3RpdmVUaWNrKCk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMudXBkYXRlRGVzaXJlVG9HcmVldCgpO1xyXG5cclxuICAgICAgICBpZiAodGhpcy5jdXJyZW50U3Vic3RhdGU/LmlzKFBhdGhUb1BsYXllclByb2NlZHVyZSkpIHtcclxuICAgICAgICAgICAgdGhpcy53aGlsZVBhdGhpbmcoKTtcclxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuY3VycmVudFN1YnN0YXRlPy5pcyhFbW90ZVN0ZXApKSB7XHJcbiAgICAgICAgICAgIHRoaXMubG9va0F0UGxheWVyKCk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG5cclxuICAgIHByb3RlY3RlZCBvbkluYWN0aXZlVGljaygpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLnVwZGF0ZURlc2lyZVRvR3JlZXQoKTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25FbnRlcigpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBwbGF5ZXIgPSB0aGlzLmNvbnRleHQuZ2V0VmFsdWUoTmVhcmVzdFBsYXllclZhcik7XHJcbiAgICAgICAgaWYgKCFwbGF5ZXIpIHJldHVybjtcclxuXHJcbiAgICAgICAgY29uc3QgaXNJbkxpbmVPZlNpZ2h0ID0gdGhpcy5jb250ZXh0LmdldFZhbHVlKE5lYXJlc3RQbGF5ZXJJbkxpbmVPZlNpZ2h0VmFyKTtcclxuXHJcbiAgICAgICAgaWYgKHRoaXMuaXNXaXRoaW5HcmVldFJhbmdlT2ZQbGF5ZXIocGxheWVyKSAmJiBpc0luTGluZU9mU2lnaHQpIHtcclxuICAgICAgICAgICAgdGhpcy5zdGFydEdyZWV0RW1vdGUoKTtcclxuICAgICAgICB9IGVsc2Uge1xyXG4gICAgICAgICAgICB0aGlzLnN0YXJ0UGF0aGluZ1RvUGxheWVyKCk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgc3RhcnRQYXRoaW5nVG9QbGF5ZXIoKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3QgcGxheWVyID0gdGhpcy5jb250ZXh0LmdldFZhbHVlKE5lYXJlc3RQbGF5ZXJWYXIpO1xyXG4gICAgICAgIGlmICghcGxheWVyKSByZXR1cm47XHJcblxyXG4gICAgICAgIGNvbnN0IHBhdGhUb1BsYXllciA9IHRoaXMuZ2V0U3Vic3RhdGUoUGF0aFRvUGxheWVyUHJvY2VkdXJlKTtcclxuICAgICAgICBwYXRoVG9QbGF5ZXIuc2V0UGxheWVyKHBsYXllci5lbnRpdHkpO1xyXG4gICAgICAgIHBhdGhUb1BsYXllci5zZXRXaXRoaW5SYWRpdXMoR3JlZXRSb3V0aW5lRGF0YS5HcmVldFJhZGl1cyk7XHJcbiAgICAgICAgcGF0aFRvUGxheWVyLnNldFNob3VsZFNwcmludCh0cnVlKTtcclxuICAgICAgICB0aGlzLnNldFN1YnN0YXRlKHBhdGhUb1BsYXllcik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBzdGFydEdyZWV0RW1vdGUoKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3QgZW1vdGVTdGVwID0gdGhpcy5nZXRTdWJzdGF0ZShFbW90ZVN0ZXApO1xyXG4gICAgICAgIGVtb3RlU3RlcC5zZXRFbW90ZUluZGV4KEdyZWV0Um91dGluZURhdGEuV2F2ZUVtb3RlSW5kZXgpO1xyXG4gICAgICAgIHRoaXMuc2V0U3Vic3RhdGUoZW1vdGVTdGVwKTtcclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25TdWJzdGF0ZUNvbXBsZXRlKHN0YXRlOiBBYnN0cmFjdFN0YXRlKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKHN0YXRlLmlzKFBhdGhUb1BsYXllclByb2NlZHVyZSkpIHtcclxuICAgICAgICAgICAgdGhpcy5zdGFydEdyZWV0RW1vdGUoKTtcclxuICAgICAgICB9IGVsc2UgaWYgKHN0YXRlLmlzKEVtb3RlU3RlcCkpIHtcclxuICAgICAgICAgICAgdGhpcy53YW50c1RvR3JlZXRQbGF5ZXIgPSBmYWxzZTtcclxuICAgICAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkNvbXBsZXRlXCIpO1xyXG4gICAgICAgICAgICB0aGlzLnNldFN1YnN0YXRlKG51bGwpO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICBwcm90ZWN0ZWQgb25TdWJzdGF0ZUZhaWx1cmUoX3N0YXRlOiBBYnN0cmFjdFN0YXRlKTogdm9pZCB7XHJcbiAgICAgICAgdGhpcy5icm9hZGNhc3RTaWduYWwoXCJvbkZhaWx1cmVcIik7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSB3aGlsZVBhdGhpbmcoKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3QgcGxheWVyID0gdGhpcy5jb250ZXh0LmdldFZhbHVlKE5lYXJlc3RQbGF5ZXJWYXIpO1xyXG4gICAgICAgIGlmICghcGxheWVyKSByZXR1cm47XHJcblxyXG4gICAgICAgIGlmICghdGhpcy5pc1dpdGhpbkdyZWV0UmFuZ2VPZlBsYXllcihwbGF5ZXIpKSByZXR1cm47XHJcblxyXG4gICAgICAgIGNvbnN0IGlzSW5MaW5lT2ZTaWdodCA9IHRoaXMuY29udGV4dC5nZXRWYWx1ZShOZWFyZXN0UGxheWVySW5MaW5lT2ZTaWdodFZhcik7XHJcbiAgICAgICAgaWYgKGlzSW5MaW5lT2ZTaWdodCkge1xyXG4gICAgICAgICAgICB0aGlzLnN0YXJ0R3JlZXRFbW90ZSgpO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIGxvb2tBdFBsYXllcigpOiB2b2lkIHtcclxuICAgICAgICBjb25zdCBwbGF5ZXIgPSB0aGlzLmNvbnRleHQuZ2V0VmFsdWUoTmVhcmVzdFBsYXllclZhcik7XHJcbiAgICAgICAgaWYgKCFwbGF5ZXIpIHJldHVybjtcclxuICAgICAgICB0aGlzLmNvbnRleHQuZW50aXR5Lmxvb2tBdChwbGF5ZXIuZW50aXR5LmxvY2F0aW9uKTtcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsiTmVhcmVzdFBsYXllckluTGluZU9mU2lnaHRWYXIiLCJOZWFyZXN0UGxheWVyVmFyIiwiUGF0aFRvUGxheWVyUHJvY2VkdXJlIiwiRW1vdGVTdGVwIiwiR3JlZXRSb3V0aW5lRGF0YSIsIkNvbXBvc2l0ZVN0YXRlIiwicmVnaXN0cnkiLCJHcmVldFJvdXRpbmUiLCJjb21wdXRlU2NvcmUiLCJjdXJyZW50U3Vic3RhdGUiLCJCYXNlU2NvcmUiLCJwbGF5ZXIiLCJjb250ZXh0IiwiZ2V0VmFsdWUiLCJpc05lYXJQbGF5ZXIiLCJ3YW50c1RvR3JlZXRQbGF5ZXIiLCJpc1dpdGhpbkdyZWV0UmFuZ2VPZlBsYXllciIsIm1zU2luY2VOZWFyUGxheWVyIiwiRGF0ZSIsIm5vdyIsImxhc3ROZWFyUGxheWVyVGltZXN0YW1wIiwiTWluRHVyYXRpb25CZWZvcmVWaXNpdCIsImRpc3RhbmNlIiwiTmVhclJhZGl1cyIsIkdyZWV0UmFkaXVzIiwidXBkYXRlRGVzaXJlVG9HcmVldCIsImN1cnJlbnRUaW1lc3RhbXAiLCJFbnRpdHlTdG9yZSIsInNldCIsImVudGl0eSIsIk1pbkR1cmF0aW9uQmVmb3JlQ2FuR3JlZXQiLCJvbkFjdGl2ZVRpY2siLCJpcyIsIndoaWxlUGF0aGluZyIsImxvb2tBdFBsYXllciIsIm9uSW5hY3RpdmVUaWNrIiwib25FbnRlciIsImlzSW5MaW5lT2ZTaWdodCIsInN0YXJ0R3JlZXRFbW90ZSIsInN0YXJ0UGF0aGluZ1RvUGxheWVyIiwicGF0aFRvUGxheWVyIiwiZ2V0U3Vic3RhdGUiLCJzZXRQbGF5ZXIiLCJzZXRXaXRoaW5SYWRpdXMiLCJzZXRTaG91bGRTcHJpbnQiLCJzZXRTdWJzdGF0ZSIsImVtb3RlU3RlcCIsInNldEVtb3RlSW5kZXgiLCJXYXZlRW1vdGVJbmRleCIsIm9uU3Vic3RhdGVDb21wbGV0ZSIsInN0YXRlIiwiYnJvYWRjYXN0U2lnbmFsIiwib25TdWJzdGF0ZUZhaWx1cmUiLCJfc3RhdGUiLCJsb29rQXQiLCJsb2NhdGlvbiIsImdldCIsImRlZmluaXRpb24iLCJpZGVudGlmaWVyIiwicHJpb3JpdHkiLCJQcmlvcml0eSIsImluaXRpYWxTdGF0ZSJdLCJtYXBwaW5ncyI6IkFBQUEsU0FBU0EsNkJBQTZCLFFBQVEsaURBQWlEO0FBQy9GLFNBQStCQyxnQkFBZ0IsUUFBUSxvQ0FBb0M7QUFDM0YsU0FBU0MscUJBQXFCLFFBQVEsNENBQTRDO0FBQ2xGLFNBQVNDLFNBQVMsUUFBUSwyQkFBMkI7QUFDckQsT0FBT0Msc0JBQXNCLDBDQUEwQztBQUV2RSxPQUFPQyxvQkFBb0Isc0NBQXNDO0FBR2pFLE1BQU1DLFdBQVc7SUFBQ0g7SUFBV0Q7Q0FBc0I7QUFFbkQsT0FBTyxNQUFNSyxxQkFBcUJGO0lBV2RHLGVBQXVCO1FBQ25DLGlEQUFpRDtRQUNqRCxJQUFJLElBQUksQ0FBQ0MsZUFBZSxLQUFLLE1BQU07WUFDL0IsT0FBT0wsaUJBQWlCTSxTQUFTO1FBQ3JDO1FBRUEsTUFBTUMsU0FBUyxJQUFJLENBQUNDLE9BQU8sQ0FBQ0MsUUFBUSxDQUFDWjtRQUNyQyxJQUFJLENBQUNVLFFBQVEsT0FBTztRQUVwQixJQUFJLElBQUksQ0FBQ0csWUFBWSxDQUFDSCxTQUFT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