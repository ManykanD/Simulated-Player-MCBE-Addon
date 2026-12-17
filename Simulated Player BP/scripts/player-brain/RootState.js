import { system } from "@minecraft/server";
import UtilitySelectorState from "../state-skeleton/states/UtilitySelectorState.js";
import { AcknowledgeRoutine } from "./Routines/adapted/AcknowledgeRoutine.js";
import { CombatRoutine } from "./Routines/adapted/CombatRoutine.js";
import { CoopRoutine } from "./Routines/adapted/CoopRoutine.js";
import { DebugRoutine } from "./Routines/adapted/DebugRoutine.js";
import { DeclutterRoutine } from "./Routines/adapted/DeclutterRoutine.js";
import { DejectionRoutine } from "./Routines/adapted/DejectionRoutine.js";
import { EatRoutine } from "./Routines/adapted/EatRoutine.js";
import { EquipArmorRoutine } from "./Routines/adapted/EquipArmorRoutine.js";
import { FarmRoutine } from "./Routines/adapted/FarmRoutine.js";
import { GreetRoutine } from "./Routines/adapted/GreetRoutine.js";
import { HuntRoutine } from "./Routines/adapted/HuntRoutine.js";
import { PassiveRoutine } from "./Routines/adapted/PassiveRoutine.js";
import { PickupRoutine } from "./Routines/adapted/PickupRoutine.js";
import { SleepRoutine } from "./Routines/adapted/SleepRoutine.js";
import { TorchRoutine } from "./Routines/adapted/TorchRoutine.js";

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
