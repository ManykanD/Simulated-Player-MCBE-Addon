import { system } from "@minecraft/server";
import UtilitySelectorState from "../state-skeleton/states/UtilitySelectorState.js";
import { AcknowledgeRoutine } from "./routines/adapted/AcknowledgeRoutine.js";
import { CombatRoutine } from "./routines/adapted/CombatRoutine.js";
import { CoopRoutine } from "./routines/adapted/CoopRoutine.js";
import { DebugRoutine } from "./routines/adapted/DebugRoutine.js";
import { DeclutterRoutine } from "./routines/adapted/DeclutterRoutine.js";
import { DejectionRoutine } from "./routines/adapted/DejectionRoutine.js";
import { EatRoutine } from "./routines/adapted/EatRoutine.js";
import { EquipArmorRoutine } from "./routines/adapted/EquipArmorRoutine.js";
import { FarmRoutine } from "./routines/adapted/FarmRoutine.js";
import { GreetRoutine } from "./routines/adapted/GreetRoutine.js";
import { HuntRoutine } from "./routines/adapted/HuntRoutine.js";
import { PassiveRoutine } from "./routines/adapted/PassiveRoutine.js";
import { PickupRoutine } from "./routines/adapted/PickupRoutine.js";
import { SleepRoutine } from "./routines/adapted/SleepRoutine.js";
import { TorchRoutine } from "./routines/adapted/TorchRoutine.js";

/**
 * The brain. Same shape as AI Players' RootState: a utility selector over the
 * routines. Inactive routines still tick so their readings stay fresh.
 *
 * The SimulatedPlayer difference is only who owns this state. AI Players puts
 * it on BigBrainComponent. Here PlayerBrainComponent owns it and ticks it.
 */
const registry = [
    CombatRoutine,
    HuntRoutine,
    TorchRoutine,
    AcknowledgeRoutine,
    CoopRoutine,
    GreetRoutine,
    PassiveRoutine,
    DebugRoutine,
    EquipArmorRoutine,
    EatRoutine,
    DejectionRoutine,
    DeclutterRoutine,
    PickupRoutine,
    FarmRoutine,
    SleepRoutine
];

export class RootState extends UtilitySelectorState {
    constructor(...args) {
        super(...args);
        this.tickSubstatesWhenInactive = true;
    }

    onSubstateFailure(state) {
        console.warn(`[Brain] ${state?.identifier ?? "routine"} failed at tick ${system.currentTick}`);
    }
}

RootState.definition = {
    identifier: "root",
    priority: 0,
    registry,
    initialState: null
};
