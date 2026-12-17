import { system } from "@minecraft/server";
import ShieldStepData from "../../data/player-brain/Steps/ShieldStepData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
import { EquipmentSlot } from "@minecraft/server";

/** How often the bot re-aims at what it is blocking. */
const AIM_INTERVAL = 10;

/**
 * Hold a shield up in the offhand while something hostile is close.
 *
 * A player blocks with the shield in the offhand and the use action held, so
 * the step puts the shield on the body, aims at the threat and holds use.
 */
export class ShieldStep extends Step {
    static definition = {
        identifier: "step:shield",
        priority: ShieldStepData.Priority
    }

    setTarget(entity) {
        if (this.isActive) return;
        this.target = entity;
    }
    setHoldTicks(ticks) {
        if (this.isActive) return;
        this.holdTicks = ticks;
    }

    onEnter() {
        this.raised = false;
        this.equipped = PlayerActions.equipFromInventory(this.context, "minecraft:shield", EquipmentSlot.Offhand);
        if (!this.equipped) return this.broadcastSignal("onFailure");
        this.raised = PlayerActions.useHeld(this.context);
    }

    onExit() {
        if (this.raised) PlayerActions.releaseHeld(this.context);
    }

    onActiveTick() {
        if (this.activeTicks % AIM_INTERVAL === 0 && this.target) PlayerActions.aim(this.context, this.target);
        if (this.raised && !this.blocking()) {
            // The raise dropped, so put it back up.
            this.raised = PlayerActions.useHeld(this.context);
        }
        if (this.activeTicks >= (this.holdTicks ?? ShieldStepData.DefaultHoldTicks)) {
            return this.broadcastSignal("onComplete");
        }
    }

    blocking() {
        try {
            return this.context.entity?.isUsingItem === true || this.context.entity?.getComponent?.("minecraft:item_use")?.isUsingItem === true;
        } catch {
            return false;
        }
    }
}
