import { EntityComponentTypes, system } from "@minecraft/server";
import HuntStepData from "../../data/player-brain/steps/HuntStepData.js";
import EnemyData from "../../data/EnemyData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

/** How far the bot will chase. */
const HUNT_RADIUS = 24;
/** How far the bot lets the prey get before giving up. */
const HUNT_LEASH = 40;
const ATTACK_RANGE = 3.5;
const ATTACK_INTERVAL = 12;
const CHASE_REPATH_INTERVAL = 10;
/** Types that are never hunted: pickups, projectiles, other bots' bodies, pathing nodes. */
const IGNORED_TYPES = [...new Set([
    ...EnemyData.IgnoredTypes,
    "minecraft:xp_orb",
    "minecraft:iron_golem",
    "minecraft:snow_golem",
    "minecraft:villager_v2",
    "minecraft:villager",
    "minecraft:wandering_trader",
    "spui:node",
    "spui:home_marker",
    "simulated:chest_opener"
])];

export class HuntStep extends Step {
    onEnter() {
        this.target = this.findPrey();
        this.nextAttackTick = 0;
    }
    onActiveTick() {
        if (!this.target?.isValid || this.isDead(this.target)) {
            this.target = this.findPrey();
            if (!this.target) return this.broadcastSignal("onComplete");
        }

        const distance = PlayerActions.distanceTo(this.context, this.target);
        if (distance > HUNT_LEASH) {
            this.target = null;
            return this.broadcastSignal("onComplete");
        }

        if (distance > ATTACK_RANGE) {
            PlayerActions.aim(this.context, this.target);
            if (this.activeTicks % CHASE_REPATH_INTERVAL === 0) this.chase();
            return;
        }

        PlayerActions.aim(this.context, this.target);
        if (system.currentTick < this.nextAttackTick) return;
        this.nextAttackTick = system.currentTick + ATTACK_INTERVAL;
        try {
            const bot = PlayerActions.bot(this.context);
            if (typeof bot?.attackEntity === "function") bot.attackEntity(this.target);
            else bot?.attack?.();
        } catch (error) {
            console.warn("[Brain] hunt attack failed: " + error);
        }
    }
    chase() {
        const bot = PlayerActions.bot(this.context);
        if (!bot) return;
        try {
            if (typeof bot.navigateToEntity === "function") bot.navigateToEntity(this.target);
            else bot.navigateToLocation?.(this.target.location);
        } catch (error) {
            console.warn("[Brain] chase failed: " + error);
        }
    }
    findPrey() {
        const entity = this.context.entity;
        if (!entity) return null;
        let candidates;
        try {
            candidates = entity.dimension.getEntities({
                location: entity.location,
                maxDistance: HUNT_RADIUS,
                excludeTypes: IGNORED_TYPES
            });
        } catch {
            return null;
        }
        let nearest = null;
        let nearestDistance = Infinity;
        for (const candidate of candidates) {
            if (candidate.id === entity.id || !candidate.isValid) continue;
            // Like AI Players' hunt filter: adults only, protected/nametagged spared.
            if (this.isBaby(candidate)) continue;
            if (candidate.typeId === "spui:home_marker") continue;
            if (candidate.hasTag?.("spui:home")) continue;
            if (candidate.hasTag?.(EnemyData.ProtectedTag)) continue;
            if (candidate.nameTag !== "" && candidate.nameTag != null) continue;
            const distance = PlayerActions.distanceTo(this.context, candidate);
            if (distance < nearestDistance) {
                nearest = candidate;
                nearestDistance = distance;
            }
        }
        return nearest;
    }
    isBaby(entity) {
        try {
            return entity.getComponent?.("minecraft:is_baby") != null;
        } catch {
            return false;
        }
    }
    isDead(entity) {
        try {
            const health = entity.getComponent?.(EntityComponentTypes.Health);
            return (health?.currentValue ?? 1) <= 0;
        } catch {
            return false;
        }
    }
    onExit(_exitType) {
        this.target = null;
    }
    constructor(...args) {
        super(...args);
        this.target = null;
        this.nextAttackTick = 0;
    }
}
HuntStep.definition = {
    identifier: "step:hunt",
    priority: HuntStepData.Priority
};
