import { TicksPerSecond } from "@minecraft/server";
class FleeStepData {
}
FleeStepData.Priority = 0;
/** Ticks spent fleeing before being forced back to attacking */ FleeStepData.TimeoutDuration = 10 * TicksPerSecond;
/** Ticks between re-aiming away from the threats */ FleeStepData.RepathInterval = 10;
/** How far ahead of the bot to aim each time */ FleeStepData.RunDistance = 16;
/** Fleeing ends once the nearest threat is this far away */ FleeStepData.SafeDistance = 24;
/** Navigation speed multiplier while fleeing */ FleeStepData.Speed = 1.3;
export { FleeStepData as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkZsZWVTdGVwRGF0YS50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBUaWNrc1BlclNlY29uZCB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5cclxuZXhwb3J0IGRlZmF1bHQgY2xhc3MgRmxlZVN0ZXBEYXRhIHtcclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgUHJpb3JpdHkgPSAwO1xyXG5cclxuICAgIC8qKiBUaWNrcyBzcGVudCBmbGVlaW5nIGJlZm9yZSBiZWluZyBmb3JjZWQgYmFjayB0byBhdHRhY2tpbmcgKi9cclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgVGltZW91dER1cmF0aW9uID0gMTAgKiBUaWNrc1BlclNlY29uZDtcclxufVxyXG4iXSwibmFtZXMiOlsiVGlja3NQZXJTZWNvbmQiLCJGbGVlU3RlcERhdGEiLCJQcmlvcml0eSIsIlRpbWVvdXREdXJhdGlvbiJdLCJtYXBwaW5ncyI6IkFBQUEsU0FBU0EsY0FBYyxRQUFRLG9CQUFvQjtBQUVwQyxNQUFNQztBQUtyQjtBQUxxQkEsYUFDTUMsV0FBVztBQUVsQyw4REFBOEQsR0FIN0NELGFBSU1FLGtCQUFrQixLQUFLSDtBQUpsRCxTQUFxQkMsMEJBS3BCIn0=