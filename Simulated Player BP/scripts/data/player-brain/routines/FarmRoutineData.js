import { TicksPerSecond } from "@minecraft/server";

class FarmRoutineData {
}
FarmRoutineData.Priority = 0;
FarmRoutineData.BaseScore = 0.75;
FarmRoutineData.ScanInterval = 2 * TicksPerSecond;
FarmRoutineData.CooldownTicks = 10 * TicksPerSecond;
FarmRoutineData.SearchRadius = 8;
FarmRoutineData.SearchHeight = 2;
FarmRoutineData.PlantRetryInterval = 4;
FarmRoutineData.MaxPlantAttempts = 5;

export { FarmRoutineData as default };