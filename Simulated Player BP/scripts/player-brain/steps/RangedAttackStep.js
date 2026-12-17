import { system } from "@minecraft/server";
import RangedAttackStepData from "../../data/player-brain/Steps/RangedAttackStepData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

/** How long a bow needs at full draw, in ticks. */
const BOW_CHARGE_TICKS = 20;
/** A crossbow needs a full load before it shoots. */
const CROSSBOW_CHARGE_TICKS = 25;
/** How often the bot re-aims while drawing. */
const AIM_INTERVAL = 5;
/** Attempts before the step gives up and lets melee take over. */
const MAX_ATTEMPTS = 3;

/**
 * Shoot a bow or crossbow at a target entity.
 *
 * This is a real player shot: hold the weapon, aim, draw with the use action,
 * release. The step only reports success when a shot actually cost an arrow.
 */
export class RangedAttackStep extends Step {
    static definition = {
        identifier: "step:ranged_attack",
        priority: RangedAttackStepData.Priority
    }

    setTarget(entity) {
        if (this.isActive) return;
        this.target = entity;
    }
    setWeapon(typeId) {
        if (this.isActive) return;
        this.weaponTypeId = typeId;
    }

    onEnter() {
        this.attempts = 0;
        this.drawing = false;
        this.drawnTicks = 0;
        this.arrowsBefore = PlayerActions.count(this.context, "minecraft:arrow");
        this.readyWeapon();
    }

    onExit() {
        if (this.drawing) this.release();
    }

    onActiveTick() {
        if (!this.isTargetUsable()) {
            if (this.drawing) this.release();
            return this.broadcastSignal("onComplete");
        }

        if (this.activeTicks % AIM_INTERVAL === 0) {
            PlayerActions.aim(this.context, this.target);
        }

        if (!this.drawing) {
            if (this.activeTicks < this.attempts * 10) return;
            this.attempts++;
            if (this.attempts > MAX_ATTEMPTS) return this.broadcastSignal("onFailure");
            this.startDrawing();
            return;
        }

        this.drawnTicks++;
        if (this.drawnTicks < this.chargeTicks()) return;

        this.release();
        if (PlayerActions.count(this.context, "minecraft:arrow") < this.arrowsBefore) {
            return this.broadcastSignal("onComplete");
        }
        // The shot did not spend an arrow, so the bow never fired.
        this.drawing = false;
        this.drawnTicks = 0;
    }

    chargeTicks() {
        return this.weaponTypeId === "minecraft:crossbow" ? CROSSBOW_CHARGE_TICKS : BOW_CHARGE_TICKS;
    }

    isTargetUsable() {
        const target = this.target;
        if (!target) return false;
        try {
            return target.isValid !== false;
        } catch {
            return false;
        }
    }

    /** Pick the weapon the target needs, then draw it once it is in hand. */
    readyWeapon() {
        const weapon = this.weaponTypeId ?? this.pickWeapon();
        if (!weapon) return this.broadcastSignal("onFailure");
        this.weaponTypeId = weapon;
        PlayerActions.selectItem(this.context, weapon);
    }

    pickWeapon() {
        const entity = this.context.entity;
        const hasArrow = PlayerActions.count(this.context, "minecraft:arrow") > 0;
        if (!hasArrow) return undefined;
        const candidates = ["minecraft:crossbow", "minecraft:bow"];
        for (const typeId of candidates) {
            if (PlayerActions.count(this.context, typeId) > 0) return typeId;
        }
        return undefined;
    }

    startDrawing() {
        PlayerActions.aim(this.context, this.target);
        this.drawing = PlayerActions.useHeld(this.context);
        this.drawnTicks = 0;
    }

    release() {
        PlayerActions.releaseHeld(this.context);
        this.drawing = false;
        this.drawnTicks = 0;
    }
}
