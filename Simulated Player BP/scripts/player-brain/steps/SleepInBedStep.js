import { system } from "@minecraft/server";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";
import BedHelper from "../../helpers/BedHelper.js";

/** How long the bot keeps trying to get into the bed. */
const GIVE_UP_TICKS = 120;
/** How often the bed is used again while getting in. */
const ATTEMPT_INTERVAL = 20;

export class SleepInBedStep extends Step {
    static definition = {
        identifier: "step:sleep_in_bed",
        priority: 0
    }

    setBed(block) {
        if (this.isActive) return;
        this.bed = block;
    }

    onEnter() {
        this.slept = false;
        this.madeHome = false;
        if (!this.bed?.location) return this.broadcastSignal("onFailure");
        PlayerActions.aim(this.context, this.bed);
    }

    onActiveTick() {
        if (!this.bed?.location) return this.broadcastSignal("onFailure");

        if (this.context.entity?.isSleeping) {
            this.slept = true;
            return this.broadcastSignal("onComplete");
        }

        if (this.activeTicks % ATTEMPT_INTERVAL === 0) this.useBed();

        if (this.activeTicks >= GIVE_UP_TICKS) {
            return this.broadcastSignal(this.slept ? "onComplete" : "onFailure");
        }
    }

    /** Right click the bed, then claim it as the respawn point, like a player. */
    useBed() {
        const bot = this.context.entity;
        const bed = this.bed;
        if (!bot || !bed?.location) return false;
        PlayerActions.aim(this.context, bed);
        const location = {
            x: Math.floor(bed.location.x),
            y: Math.floor(bed.location.y),
            z: Math.floor(bed.location.z)
        };
        try {
            bot.interactWithBlock?.(location);
        } catch (error) {
            console.warn("[Brain] bed use failed: " + error);
            return false;
        }
        this.madeHome = this.claimHome(location) || this.madeHome;
        return true;
    }

    /** A bed you slept in is the bed you respawn at. */
    claimHome(location) {
        const bot = this.context.entity;
        const entity = this.context.entity;
        try {
            bot?.setSpawnPoint?.({ dimension: entity.dimension, x: location.x + 0.5, y: location.y, z: location.z + 0.5 });
        } catch {
            // Not fatal: the bed is still usable next night.
        }
        try {
            this.context.remember?.("home_bed", { x: location.x, y: location.y, z: location.z, at: system.currentTick });
        } catch {
            // Memory is a convenience, not a requirement.
        }
        return true;
    }

    constructor(...args) {
        super(...args);
        this.bed = null;
        this.slept = false;
        this.madeHome = false;
    }
}

export default SleepInBedStep;
