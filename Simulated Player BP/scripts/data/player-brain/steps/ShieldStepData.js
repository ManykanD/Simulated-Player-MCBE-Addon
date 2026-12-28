import { TicksPerSecond } from "@minecraft/server";
class ShieldStepData {
}
ShieldStepData.Priority = 0;
/** How long a shield is held up when nothing tells it otherwise. */
ShieldStepData.DefaultHoldTicks = 2 * TicksPerSecond;
export { ShieldStepData as default };
