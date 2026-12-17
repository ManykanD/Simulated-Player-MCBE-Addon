import StareStepData from "../../data/player-brain/steps/StareStepData.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

/** SimulatedPlayer implementation of AIP's stare_at_player step. */
export class StareAtPlayerStep extends Step {
    setDuration(ticks) {
        this.duration = Math.max(0, Number(ticks) || 0);
    }

    clearNavigation() {
        try { this.entity?.getMobComponent?.("GroupComponent")?.remove?.("procedure:path_to_target"); } catch {}
        PlayerActions.stopMovement(this.context);
    }

    onEnter(memory) {
        super.onEnter(memory);
        this.clearNavigation();
        this.lastLookTargetId = null;
        this.lastLookTick = -Infinity;
        this.warnedLookFailure = false;
        this.lookAtNearestPlayer(true);
    }

    onActiveTick() {
        super.onActiveTick();
        if (!this.isActive || this.isFinished) return;
        // lookAtEntity(..., Continuous) tracks the live entity. Re-select only
        // occasionally so a nearer player can take over without restarting aim
        // every couple of ticks.
        if (this.activeTicks % 20 === 0) this.lookAtNearestPlayer(false);
        if (this.duration > 0 && this.activeTicks >= this.duration) this.complete();
    }

    findNearestPlayer() {
        try {
            const players = this.entity.dimension.getPlayers({ location: this.entity.location });
            let nearest = null;
            let nearestDistance = Infinity;
            for (const player of players) {
                if (!player?.isValid || player.id === this.entity.id) continue;
                if (player.hasTag?.("spui:player") || player.hasTag?.("simulated:player")) continue;
                const dx = player.location.x - this.entity.location.x;
                const dy = player.location.y - this.entity.location.y;
                const dz = player.location.z - this.entity.location.z;
                const distance = Math.hypot(dx, dy, dz);
                if (distance < nearestDistance) {
                    nearest = player;
                    nearestDistance = distance;
                }
            }
            return nearest ? { entity: nearest, distance: nearestDistance } : null;
        } catch {
            return null;
        }
    }

    lookAtNearestPlayer(force = false) {
        const nearest = this.findNearestPlayer();
        const player = nearest?.entity;
        if (!player?.isValid || nearest.distance > 16) return false;
        if (!force && player.id === this.lastLookTargetId && this.activeTicks - this.lastLookTick < 20) return true;

        // Entity.lookAt(Vector3) is not supported for players in this runtime.
        // This is the native SimulatedPlayer API on the actual context.entity.
        try {
            this.entity.lookAtEntity(player, "Continuous");
            this.lastLookTargetId = player.id;
            this.lastLookTick = this.activeTicks;
            return true;
        } catch (entityError) {
            try {
                const head = player.getHeadLocation?.() ?? player.location;
                this.entity.lookAtLocation({ x: head.x, y: head.y, z: head.z }, "Continuous");
                this.lastLookTargetId = player.id;
                this.lastLookTick = this.activeTicks;
                return true;
            } catch (locationError) {
                if (!this.warnedLookFailure) {
                    console.warn(`[StareAtPlayerStep] native SimulatedPlayer look failed: ${locationError ?? entityError}`);
                    this.warnedLookFailure = true;
                }
                return false;
            }
        }
    }

    constructor(...args) {
        super(...args);
        this.duration = 0;
        this.lastLookTargetId = null;
        this.lastLookTick = -Infinity;
        this.warnedLookFailure = false;
    }
}

StareAtPlayerStep.definition = {
    identifier: "step:stare_at_player",
    priority: StareStepData.Priority
};
