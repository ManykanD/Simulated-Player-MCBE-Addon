import { system } from "@minecraft/server";
import { LocationVar } from "../Context/LocationVar.js";
import SPBData from "../../data/SPBData.js";
import PathToTargetProcedureData from "../../data/player-brain/Procedures/PathToTargetProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import { NavigateToTargetStep } from "../Steps/NavigateToTargetStep.js";
import { RecoverPathProcedure } from "./RecoverPathProcedure.js";
import { EntityUtil } from "../../utils/EntityUtil.js";
const registry = [NavigateToTargetStep, RecoverPathProcedure];
const NAVIGATION_GROUP = "procedure:path_to_target";

export class PathToTargetProcedure extends Procedure {
    setTarget(target) {
        const changed = this.target !== target;
        this.target = target;
        this.warmupStartTick = system.currentTick;
        if (!this.isActive) return;
        if (this.currentSubstate?.is(RecoverPathProcedure)) return;
        this.setNavigationState(changed);
    }
    setWithinRadius(radius) { this.withinRadius = radius; }
    setCanStartStaircase(canStart) { this.canStartStaircase = canStart; }
    setCanPlaceBlocks(canPlace) { this.canPlaceBlocks = canPlace; }
    setCanBreakBlocks(canBreak) { this.canBreakBlocks = canBreak; }

    onEnter(memory) {
        if (memory) this.restoreMemory(memory);
        if (!this.target?.isValid) {
            this.target = null;
            this.broadcastSignal("onComplete");
            return;
        }
        this.instantCompleteStreak = 0;
        if (this.withinRadius === null) this.withinRadius = PathToTargetProcedureData.DefaultWithinRadius;
        this.warmupStartTick = system.currentTick;
        system.run(() => this.setNavigationState(true));
    }

    setNavigationState(force = false) {
        if (!this.isActive) return;
        if (!this.currentSubstate?.is(NavigateToTargetStep)) {
            const navigateToTarget = this.getSubstate(NavigateToTargetStep);
            this.setSubstate(navigateToTarget);
            navigateToTarget.subscribeToSignal("onStuck", () => this.broadcastSignal("onStuck"));
        }
        this.requestNavigation(force);
    }

    requestNavigation(force = false) {
        const entity = this.context.entity;
        if (!entity?.isValid) return;
        const group = entity.getMobComponent?.("GroupComponent");
        if (!this.target?.isValid) {
            try { group?.remove?.(NAVIGATION_GROUP); } catch {}
            try { entity.stopMoving?.(); } catch {}
            return;
        }

        const goal = this.target.location;
        // GroupComponent is the SimulatedPlayer adapter: it requests native
        // navigation, tries a nearby standable point when the target is inside
        // a solid block, and reissues a stopped path through its watchdog.
        if (group?.groups?.has?.(NAVIGATION_GROUP)) {
            group.add(NAVIGATION_GROUP, {
                target: this.target,
                goal: goal ? { x: goal.x, y: goal.y, z: goal.z } : null,
                speed: 1,
                force
            });
            return;
        }

        // Fallback for entities without the script-side group adapter.
        // The context still contains the raw native entity; only movement calls
        // are delegated to the ArtificialPlayer adapter when one is attached.
        const controller = this.context.controller?.entity === entity
            ? this.context.controller
            : entity;
        try {
            if (typeof controller.navigateToEntity === "function") {
                controller.navigateToEntity(this.target, 1);
                return;
            }
        } catch {}
        try {
            if (goal && typeof controller.navigateToLocation === "function") {
                controller.navigateToLocation({ x: goal.x, y: goal.y, z: goal.z }, 1);
            }
        } catch {}
    }

    refreshNavigation() {
        if (!this.isActive || !this.target?.isValid || this.currentSubstate?.is(RecoverPathProcedure)) return;
        this.setNavigationState(true);
    }

    restoreMemory(memory) {
        if (!this.target) this.target = EntityUtil.getEntityById(memory.targetId) ?? null;
        if (this.withinRadius === null) this.withinRadius = memory.radius;
    }

    createMemory() {
        if (!this.target?.isValid) return undefined;
        return { targetId: this.target.id, radius: this.withinRadius };
    }

    onActiveTick() {
        if (!this.target?.isValid) return this.onReachTarget();
        this.targetLocation = V3.fromEntity(this.target, overworld);
        if (this.distanceToTarget(0) <= this.withinRadius) return this.onReachTarget();
        if (this.distanceToTarget(SPBData.WaistLevel) <= this.withinRadius) return this.onReachTarget();
        this.handleStuckCheck();
    }

    onExit() {
        const entity = this.context.entity;
        try { entity?.getMobComponent?.("GroupComponent")?.remove?.(NAVIGATION_GROUP); } catch {}
        const controller = this.context.controller?.entity === entity ? this.context.controller : entity;
        try { controller?.stopMoving?.(); } catch {}
        if (controller !== entity) { try { entity?.stopMoving?.(); } catch {} }
    }

    onReachTarget() {
        this.target = null;
        this.broadcastSignal("onComplete");
    }

    distanceToTarget(yOffset = 0) {
        if (!this.target?.isValid || !this.targetLocation) return Infinity;
        const feet = this.context.getValue(LocationVar);
        if (!feet) return Infinity;
        const location = (typeof feet.$ === 'function' || feet.$) ? feet.$.add(new V3(0, yOffset, 0)) : feet;
        return this.targetLocation.distance?.(location) ?? Infinity;
    }

    handleStuckCheck() {
        const speed = new V3(this.context.entity.getVelocity()).length();
        const isSwimming = this.context.entity.isInWater === true || this.context.entity.isSwimming === true;
        const stillThreshold = isSwimming ? PathToTargetProcedureData.SwimmingStillSpeedThreshold : PathToTargetProcedureData.StillSpeedThreshold;
        const isStill = speed <= stillThreshold;
        const isWarmingUp = system.currentTick - this.warmupStartTick < PathToTargetProcedureData.StillWarmupDuration;
        const isRecovering = this.currentSubstate?.is(RecoverPathProcedure) ?? false;
        if (isWarmingUp || !isStill || isRecovering) this.stillTicks = 0;
        else this.stillTicks++;
        const stillDuration = isSwimming ? PathToTargetProcedureData.SwimmingStillRecoverDuration : PathToTargetProcedureData.StillRecoverDuration;
        if (this.stillTicks >= stillDuration) this.recover();
    }

    shouldStartStaircase() {
        if (!this.target || !this.canStartStaircase) return false;
        const yDiff = this.target.location.y - this.context.entity.location.y;
        return yDiff < PathToTargetProcedureData.StaircaseYThreshold;
    }

    recover() {
        // Match AI Players: recovery is a normal sub-procedure. Do not impose
        // an arbitrary retry cap; PathToNodeProcedure creates a reroute node
        // when recovery genuinely fails.
        this.stillTicks = 0;
        if (this.shouldStartStaircase()) {
            this.broadcastSignal("onStartStaircase");
            return;
        }
        const entity = this.context.entity;
        try { entity?.getMobComponent?.("GroupComponent")?.remove?.(NAVIGATION_GROUP); } catch {}
        const controller = this.context.controller?.entity === entity ? this.context.controller : entity;
        try { controller?.stopMoving?.(); } catch {}
        if (controller !== entity) { try { entity?.stopMoving?.(); } catch {} }
        const recoverPath = this.getSubstate(RecoverPathProcedure);
        if (this.target) recoverPath.setTarget(V3.fromEntity(this.target, overworld));
        recoverPath.setCanPlaceBlocks(this.canPlaceBlocks);
        recoverPath.setCanBreakBlocks(this.canBreakBlocks);
        this.setSubstate(recoverPath);
    }

    onSubstateComplete(state) {
        if (state.is(RecoverPathProcedure)) this.setNavigationState(true);
    }
    onSubstateFailure(_state) { return this.broadcastSignal("onFailure"); }

    constructor(...args) {
        super(...args);
        this.target = null;
        this.withinRadius = null;
        this.canStartStaircase = true;
        this.canPlaceBlocks = true;
        this.canBreakBlocks = true;
        this.warmupStartTick = 0;
        this.stillTicks = 0;
        this.targetLocation = null;
        this.instantCompleteStreak = 0;
    }
}
PathToTargetProcedure.definition = {
    identifier: "procedure:path_to_target",
    priority: PathToTargetProcedureData.Priority,
    registry,
    initialState: null
};
