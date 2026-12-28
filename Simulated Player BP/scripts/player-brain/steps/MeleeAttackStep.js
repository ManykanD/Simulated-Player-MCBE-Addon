import { EntityComponentTypes, system } from "@minecraft/server";
import MeleeAttackStepData from "../../data/player-brain/steps/MeleeAttackStepData.js";
import EnemyData from "../../data/EnemyData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

/** AIP's nearest_attackable_target component group uses max_dist: 64. */
const SEARCH_RADIUS = 64;
/** SimulatedPlayer chase requests are refreshed instead of restarted every tick. */
const CHASE_REPATH_INTERVAL = 10;
/** Match the native melee reach used by AIP's melee_attack component. */
const ATTACK_RANGE = 3.5;
/** Player attack cooldown, in ticks. */
const ATTACK_INTERVAL = 12;

/**
 * AI Players' JS MeleeAttackStep only detects being stuck. Its entity JSON
 * component group supplies native nearest-target, chase and attack behavior.
 * SimulatedPlayer is minecraft:player, so that native mob group cannot be
 * attached to it; this step performs the equivalent using the ArtificialPlayer API.
 */
export class MeleeAttackStep extends Step {
    onEnter() {
        this.nextAttackTick = 0;
        this.lastChaseTick = -Infinity;
        this.lastChaseTargetId = null;
        this.target = this.findTarget();
    }

    onActiveTick() {
        if (!this.target?.isValid || this.isDead(this.target) || !this.isAttackable(this.target)) {
            this.target = this.findTarget();
            this.lastChaseTargetId = null;
            if (!this.target) {
                PlayerActions.stopMovement(this.context);
                return this.broadcastSignal("onComplete");
            }
        }

        const bot = PlayerActions.bot(this.context);
        const distance = PlayerActions.distanceTo(this.context, this.target);
        PlayerActions.aim(this.context, this.target);

        if (distance > ATTACK_RANGE) {
            const targetChanged = this.lastChaseTargetId !== this.target.id;
            if (targetChanged || system.currentTick - this.lastChaseTick >= CHASE_REPATH_INTERVAL) {
                this.lastChaseTick = system.currentTick;
                this.lastChaseTargetId = this.target.id;
                try {
                    if (typeof bot?.navigateToEntity !== "function") {
                        throw new Error("ArtificialPlayer navigateToEntity API is unavailable");
                    }
                    const result = bot.navigateToEntity(this.target, 1);
                    if (result === false) {
                        console.warn(`[Brain] melee chase was rejected for ${this.target.typeId}`);
                    }
                } catch (error) {
                    console.warn(`[Brain] melee chase failed for ${this.target.typeId}: ${error}`);
                }
                return;
            }
            return;
        }

        PlayerActions.stopMovement(this.context);
        if (system.currentTick < this.nextAttackTick) return;
        this.nextAttackTick = system.currentTick + ATTACK_INTERVAL;
        try {
            if (typeof bot?.attackEntity === "function") {
                bot.attackEntity(this.target);
            } else if (typeof bot?.attack === "function") {
                bot.attack();
            } else {
                console.warn("[Brain] melee attack API is unavailable on the SimulatedPlayer controller");
            }
        } catch (error) {
            console.warn("[Brain] melee attack failed: " + error);
        }
    }

    onExit(_exitType) {
        PlayerActions.stopMovement(this.context);
        this.target = null;
        this.lastChaseTargetId = null;
        this.lastChaseTick = -Infinity;
    }

    /** AIP filter: enemy tag, not protected, not nametagged, within 64 blocks. */
    findTarget() {
        const entity = this.context.entity;
        if (!entity) return null;
        let candidates;
        try {
            candidates = entity.dimension.getEntities({
                location: entity.location,
                maxDistance: SEARCH_RADIUS,
                excludeTypes: EnemyData.IgnoredTypes,
                excludeTags: [EnemyData.ProtectedTag]
            });
        } catch (error) {
            console.warn(`[Brain] melee target search failed: ${error}`);
            return null;
        }

        let nearest = null;
        let nearestDistance = Infinity;
        for (const candidate of candidates) {
            if (candidate.id === entity.id || !candidate.isValid || this.isDead(candidate) || !this.isAttackable(candidate)) continue;
            const distance = PlayerActions.distanceTo(this.context, candidate);
            if (distance < nearestDistance) {
                nearest = candidate;
                nearestDistance = distance;
            }
        }
        return nearest;
    }

    isAttackable(entity) {
        try {
            if (!entity?.isValid) return false;
            if (EnemyData.IgnoredTypes.includes(entity.typeId)) return false;
            if (EnemyData.ProtectedTypes.includes(entity.typeId)) return false;
            if (EnemyData.UntaggedTargetSkipTypes.includes(entity.typeId)) return false;
            if (entity.hasTag?.("spui:home")) return false;
            if (entity.hasTag?.(EnemyData.ProtectedTag)) return false;
            if (entity.nameTag !== "" && entity.nameTag != null) return false;
            return entity.hasTag?.(EnemyData.EnemyTag) === true;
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

    constructor(...args) {
        super(...args);
        this.target = null;
        this.nextAttackTick = 0;
        this.lastChaseTick = -Infinity;
        this.lastChaseTargetId = null;
    }
}

MeleeAttackStep.definition = {
    identifier: "step:melee_attack",
    priority: MeleeAttackStepData.Priority
};
