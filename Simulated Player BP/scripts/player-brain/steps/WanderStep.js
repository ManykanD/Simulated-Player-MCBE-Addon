import { system } from "@minecraft/server";
import WanderStepData from "../../data/player-brain/steps/WanderStepData.js";
import { isStandablePosition } from "../../utils/StandablePosition.js";
import { Step } from "../Step.js";
import { PlayerActions } from "./PlayerActions.js";

const NAVIGATION_GROUP = "procedure:path_to_target";
const WALK_SPEED = 0.85;
const SPRINT_SPEED = 1.0;

/**
 * AIP's step activates minecraft:behavior.random_stroll through a custom
 * entity event. A SimulatedPlayer is a real minecraft:player and cannot take
 * that custom mob group, so this uses its native GameTest pathfinder instead.
 * A failed random destination is not a routine failure: AIP's random_stroll
 * simply waits for another usable point, so this step does the same.
 */
export class WanderStep extends Step {
    setShouldSprint(shouldSprint) {
        this.shouldSprint = shouldSprint === true;
    }

    movementController() {
        const controller = PlayerActions.bot(this.context);
        return controller?.entity === this.entity ? controller : this.entity;
    }

    clearPreviousNavigation() {
        try { this.entity?.getMobComponent?.("GroupComponent")?.remove?.(NAVIGATION_GROUP); } catch {}
        PlayerActions.stopMovement(this.context);
        try { this.movementController().isSprinting = false; } catch {}
        try { if (this.movementController() !== this.entity) this.entity.isSprinting = false; } catch {}
    }

    onEnter(memory) {
        super.onEnter(memory);
        this.clearPreviousNavigation();
        this.targetLocation = null;
        this.sampleLocation = this.snapshotLocation();
        this.stillSamples = 0;
        this.failedSearches = 0;
        this.nextRequestTick = 2;
        this.requestPending = false;
        this.entryTimeout = system.runTimeout(() => {
            this.entryTimeout = undefined;
            if (this.isActive && !this.isFinished) this.requestNextPoint();
        }, 2);
    }

    snapshotLocation() {
        const p = this.entity?.location;
        return p ? { x: p.x, y: p.y, z: p.z } : null;
    }

    onActiveTick() {
        super.onActiveTick();
        if (!this.isActive || this.isFinished) return;
        if (!this.entity?.isValid) return this.fail();
        if (this.activeTicks >= WanderStepData.Duration) return this.complete();

        if (!this.targetLocation) {
            if (this.activeTicks >= this.nextRequestTick) this.requestNextPoint();
            return;
        }

        const pos = this.entity.location;
        const dx = this.targetLocation.x - pos.x;
        const dy = this.targetLocation.y - pos.y;
        const dz = this.targetLocation.z - pos.z;
        if (Math.hypot(dx, dz) <= 1.35 && Math.abs(dy) <= 2.25) {
            this.clearPreviousNavigation();
            this.targetLocation = null;
            this.nextRequestTick = this.activeTicks + 2;
            return;
        }

        if (this.activeTicks % 20 === 0) {
            const previous = this.sampleLocation;
            const moved = previous
                ? Math.hypot(pos.x - previous.x, pos.y - previous.y, pos.z - previous.z)
                : 1;
            this.sampleLocation = { x: pos.x, y: pos.y, z: pos.z };
            this.stillSamples = moved < 0.2 ? this.stillSamples + 1 : 0;
            if (this.stillSamples >= 2) {
                this.clearPreviousNavigation();
                this.targetLocation = null;
                this.nextRequestTick = this.activeTicks + 2;
                this.stillSamples = 0;
            }
        }
    }

    findRandomWalkablePoints() {
        const entity = this.entity;
        const dimension = entity?.dimension;
        const current = entity?.location;
        if (!dimension || !current) return [];

        const baseY = Math.floor(current.y);
        const candidates = [];
        const seen = new Set();
        const yOffsets = [0, 1, -1, 2, -2, 3, -3];

        for (let attempt = 0; attempt < 240 && candidates.length < 32; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            // AIP's random_stroll uses xz_dist: 8 and y_dist: 3.
            const radius = 1.5 + Math.random() * 6.5;
            const x = Math.floor(current.x + Math.cos(angle) * radius);
            const z = Math.floor(current.z + Math.sin(angle) * radius);
            const key = `${x},${z}`;
            if (seen.has(key)) continue;
            seen.add(key);

            for (const offset of yOffsets) {
                const feetY = baseY + offset;
                if (!isStandablePosition(dimension, x, feetY, z)) continue;
                const point = { x: x + 0.5, y: feetY, z: z + 0.5 };
                const distance = Math.hypot(point.x - current.x, point.y - current.y, point.z - current.z);
                candidates.push({ ...point, score: distance + Math.random() * 1.5 });
                break;
            }
        }

        // Try closer destinations first; a short full path is more reliable
        // than immediately choosing a far point across a cliff or tree line.
        candidates.sort((a, b) => a.score - b.score);
        return candidates;
    }

    isNavigationAccepted(result) {
        if (result === null || result === undefined) return true;
        if (typeof result === "number") return result === 0;
        if (typeof result.isFullPath === "boolean") {
            if (result.isFullPath) return true;
            try { return (result.getPath?.() ?? []).length > 0; } catch { return false; }
        }
        return result !== false;
    }

    requestNextPoint() {
        if (!this.isActive || this.isFinished || !this.entity?.isValid) return false;
        this.requestPending = false;

        // The GameTest navigation API requires the player to be grounded.
        // Do not count an airborne request as a failed destination.
        if (this.entity.isOnGround === false) {
            this.nextRequestTick = this.activeTicks + 5;
            return false;
        }

        const candidates = this.findRandomWalkablePoints();
        if (candidates.length === 0) {
            this.failedSearches++;
            this.nextRequestTick = this.activeTicks + 15;
            return false;
        }

        this.clearPreviousNavigation();
        const controller = this.movementController();
        const speed = this.shouldSprint ? SPRINT_SPEED : WALK_SPEED;
        let lastError = null;

        for (const point of candidates.slice(0, 24)) {
            try {
                controller.isSprinting = this.shouldSprint;
                const result = controller.navigateToLocation(
                    { x: point.x, y: point.y, z: point.z },
                    Math.max(0, Math.min(1, speed))
                );
                if (!this.isNavigationAccepted(result)) {
                    controller.stopMoving?.();
                    continue;
                }

                this.targetLocation = { x: point.x, y: point.y, z: point.z };
                this.failedSearches = 0;
                this.sampleLocation = this.snapshotLocation();
                this.stillSamples = 0;
                this.nextRequestTick = this.activeTicks + 20;
                return true;
            } catch (error) {
                lastError = error;
                try { controller.stopMoving?.(); } catch {}
            }
        }

        this.targetLocation = null;
        this.failedSearches++;
        this.nextRequestTick = this.activeTicks + 15;
        try { controller.isSprinting = false; } catch {}
        // Only emit a diagnostic occasionally; unreachable random points are
        // normal for random_stroll and must not fail the whole routine.
        if (this.failedSearches === 3) {
            console.warn(`[WanderStep] three destination batches were rejected; retrying: ${lastError ?? "no full/partial path"}`);
        }
        return false;
    }

    onExit(exitType) {
        if (this.entryTimeout !== undefined) {
            try { system.clearRun(this.entryTimeout); } catch {}
            this.entryTimeout = undefined;
        }
        this.clearPreviousNavigation();
        super.onExit(exitType);
    }

    constructor(...args) {
        super(...args);
        this.shouldSprint = false;
        this.targetLocation = null;
        this.sampleLocation = null;
        this.stillSamples = 0;
        this.failedSearches = 0;
        this.nextRequestTick = 2;
        this.requestPending = false;
        this.entryTimeout = undefined;
    }
}

WanderStep.definition = {
    identifier: "step:wander",
    priority: WanderStepData.Priority
};
