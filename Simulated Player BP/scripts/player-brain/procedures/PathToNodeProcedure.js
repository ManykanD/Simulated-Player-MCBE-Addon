import { LocationVar } from "../context/LocationVar.js";
import PathToNodeProcedureData from "../../data/player-brain/procedures/PathToNodeProcedureData.js";
import V2 from "../../helpers/vectors/V2.js";
import V3 from "../../helpers/vectors/V3.js";
import Volume from "../../helpers/vectors/Volume.js";
import { Procedure } from "../Procedure.js";
import { ExitType } from "../../state-skeleton/Types.js";
import AsyncUtils from "../../utils/AsyncUtils.js";
import BlockUtils from "../../utils/BlockUtils.js";
import DirectionUtil from "../../utils/DirectionUtil.js";
import { PathToTargetProcedure } from "./PathToTargetProcedure.js";
import { EntityUtil } from "../../utils/EntityUtil.js";
import EntityStore from "../../store/EntityStore.js";
import { findStandableNear } from "../../utils/StandablePosition.js";
import { createPathNode } from "../support/PathNode.js";
export let showPathNodes = true;
export function setShowPathNodes(value) { showPathNodes = value; }
function applyNodeVisibility(node) {
    if (!node?.isValid) return;
    try { node.triggerEvent(showPathNodes ? "spui:show" : "spui:hide"); } catch {}
}
const registry = [
    PathToTargetProcedure
];
export class PathToNodeProcedure extends Procedure {
    setPrimaryLocation(location) {
        if (location && this.primaryLocation?.equals(location)) return;
        this.primaryLocation = location;
        if (this.isActive) this.onPrimaryLocationChanged(location);
    }
    setWithinRadius(radius) {
        this.withinRadius = radius;
    }
    setCanPlaceBlocks(canPlace) {
        this.canPlaceBlocks = canPlace;
    }
    setCanBreakBlocks(canBreak) {
        this.canBreakBlocks = canBreak;
    }
    onPrimaryLocationChanged(location) {
        if (!location) return this.removePrimaryNode();
        if (this.primaryNode?.isValid) {
            // Entity nodes have no getMobComponent — only the script PathNode does.
            const nodeComponent = typeof this.primaryNode.getMobComponent === "function"
                ? this.primaryNode.getMobComponent("NodeComponent")
                : null;
            if (nodeComponent) nodeComponent.updateLocation(location);
            else this.primaryNode.teleport(this.getMarkerSpawnLocation(location));
        } else this.addPrimaryNode(location);
        if (this.secondaryNodes.length === 0) {
            this.updateTarget();
        }
    }
    onEnter(memory) {
        if (memory) this.restoreMemory(memory);
        const pathToTarget = this.getSubstate(PathToTargetProcedure);
        pathToTarget.setCanBreakBlocks(this.canBreakBlocks);
        pathToTarget.setCanPlaceBlocks(this.canPlaceBlocks);
        this.subscribeToPathToTargetSignals(pathToTarget);
        if (this.withinRadius === null) this.withinRadius = PathToNodeProcedureData.WithinRadius;
        // No primary location means the caller misconfigured the procedure
        // (or the feature root was unavailable). Fail instead of completing:
        // an instant complete here can ping-pong the state machine.
        if (!this.primaryLocation) { this._failOnTick = true; return; }
        this.addPrimaryNode(this.primaryLocation);
        if (this.staircaseLocation && this.staircaseDirection) {
            this.spawnStaircaseNode(this.staircaseLocation);
            pathToTarget.setCanStartStaircase(false);
        }
        this.updateTarget();
    }
    restoreMemory(memory) {
        if (this.primaryLocation) return;
        if (memory.targetLocation) this.primaryLocation = V3.fromSerializedLocation(memory.targetLocation);
        if (memory.staircaseLocation) {
            this.staircaseLocation = V3.fromSerializedLocation(memory.staircaseLocation);
        }
        if (memory.staircaseDirection) {
            this.staircaseDirection = new V2(memory.staircaseDirection.x, memory.staircaseDirection.z);
        }
        if (memory.nextStaircaseStepIsDown !== undefined) {
            this.nextStaircaseStepIsDown = memory.nextStaircaseStepIsDown;
        }
    }
    createMemory() {
        if (!this.primaryLocation) return undefined;
        const memory = {
            targetLocation: this.primaryLocation.toJSON()
        };
        if (this.staircaseLocation && this.staircaseDirection) {
            memory.staircaseLocation = this.staircaseLocation.toJSON();
            memory.staircaseDirection = {
                x: this.staircaseDirection.x,
                z: this.staircaseDirection.z
            };
            memory.nextStaircaseStepIsDown = this.nextStaircaseStepIsDown;
        }
        return memory;
    }

    /**
     * Node markers used to be spawned exactly on their feature block (e.g. a
     * tree's root, which sits INSIDE the solid trunk). The SimulatedPlayer
     * pathfinder can never path into a solid block, so the bot stood still
     * staring at the tree. Spawn the marker on the closest standable spot
     * beside the feature instead — like AI Players, whose mobs walk up to the
     * node marker and stop within a block of it.
     */
    getMarkerSpawnLocation(location) {
        try {
            const dimension = location.dimension ?? overworld;
            const standable = findStandableNear(dimension, location);
            if (standable) return { x: standable.x + 0.5, y: standable.y, z: standable.z + 0.5 };
        } catch { /* unloaded chunks: fall back to the raw location */ }
        return { x: location.x, y: location.y, z: location.z };
    }

    addPrimaryNode(location) {
        if (!location.dimension) location.setDimension(overworld);
        PathToNodeProcedure.globalNodeIndex++;
        PathToNodeProcedure.globalNodeIndex %= PathToNodeProcedureData.MaxNodeIndex + 1;
        this.nodeIndex = PathToNodeProcedure.globalNodeIndex;
        if (!location.isLoaded()) {
            // Far targets (for example home) sit in unloaded chunks. Keep a
            // script node so navigation can still walk toward the location.
            this.primaryNode = createPathNode(location, location.dimension);
            return;
        }
        const node = EntityUtil.spawnEntity("spui:node", this.getMarkerSpawnLocation(location), location.dimension);
        EntityStore.setOwner(node, this.context.entity);
        node.setProperty("spui:node", this.nodeIndex);
        node.addTag("spui:disabled");
        applyNodeVisibility(node);
        // Simulated Player is a real player — it has no spui:node property.
        // The index stays on the node entity and on this.nodeIndex.
        this.primaryNode = node;
    }
    addSecondaryNode(location) {
        if (!location.dimension) throw new Error("Invalid location dimension");
        if (!location.isLoaded()) return;
        const node = EntityUtil.spawnEntity("spui:node", this.getMarkerSpawnLocation(location), location.dimension);
        EntityStore.setOwner(node, this.context.entity);
        node.setProperty("spui:node", this.nodeIndex);
        node.setProperty("spui:type", 1);
        node.addTag("spui:disabled");
        applyNodeVisibility(node);
        this.secondaryNodes.push(node);
        this.updateTarget();
    }
    updateTarget() {
        this.secondaryNodes = this.secondaryNodes.filter((n)=>n.isValid);
        if (this.currentStaircaseNode && !this.currentStaircaseNode.isValid) this.currentStaircaseNode = null;
        const nextSecondary = this.secondaryNodes[0] ?? null;
        const nextStaircase = this.currentStaircaseNode;
        const primary = this.primaryNode;
        if (nextSecondary) {
            nextSecondary.removeTag("spui:disabled");
            if (nextStaircase?.isValid) nextStaircase.addTag("spui:disabled");
            if (primary?.isValid) primary.addTag("spui:disabled");
            const pathToTarget = this.getSubstate(PathToTargetProcedure);
            pathToTarget.setWithinRadius(PathToNodeProcedureData.WithinRadius);
            pathToTarget.setTarget(nextSecondary);
        } else if (nextStaircase) {
            nextStaircase.removeTag("spui:disabled");
            if (primary?.isValid) primary.addTag("spui:disabled");
            const pathToTarget = this.getSubstate(PathToTargetProcedure);
            pathToTarget.setWithinRadius(PathToNodeProcedureData.WithinRadius);
            pathToTarget.setTarget(nextStaircase);
        } else {
            if (primary?.isValid) primary.removeTag("spui:disabled");
            const pathToTarget = this.getSubstate(PathToTargetProcedure);
            pathToTarget.setWithinRadius(this.withinRadius);
            pathToTarget.setTarget(primary);
        }
    }
    onSubstateFailure(_state) {
        //Give up the pathfinding if block placing/breaking is restricted
        if (!this.canPlaceBlocks || !this.canBreakBlocks) return this.broadcastSignal("onFailure");
        this.spawnFailureNode();
    }
    onSubstateComplete(_state) {
        if (this.secondaryNodes.length !== 0) return this.onReachSecondaryNode();
        if (this.currentStaircaseNode) return this.onReachStaircaseNode();
        this.broadcastSignal("onComplete");
    }
    subscribeToPathToTargetSignals(pathToTarget) {
        pathToTarget.subscribeToSignal("onStartStaircase", ()=>this.onStaircaseSignal());
        pathToTarget.subscribeToSignal("onStuck", ()=>{
            this.resetPath(true);
        });
    }
    enterPathToTarget() {
        const pathToTarget = this.getSubstate(PathToTargetProcedure);
        pathToTarget.setCanPlaceBlocks(this.canPlaceBlocks);
        pathToTarget.setCanBreakBlocks(this.canBreakBlocks);
        this.setSubstate(pathToTarget);
        this.subscribeToPathToTargetSignals(pathToTarget);
    }
    onReachSecondaryNode() {
        const node = this.secondaryNodes.shift();
        if (node.isValid) node.remove();
        this.updateTarget();
        this.enterPathToTarget();
    }
    removePrimaryNode() {
        if (!this.primaryNode) return;
        if (this.primaryNode.isValid) this.primaryNode.remove();
        this.primaryNode = null;
    }
    removeAllSecondaryNodes() {
        for (const node of this.secondaryNodes){
            if (node.isValid) node.remove();
        }
        this.secondaryNodes = [];
        this.clearStaircase();
    }
    onExit(exitType) {
        if (exitType === ExitType.Shutdown) return;
        this.removeAllSecondaryNodes();
        this.setPrimaryLocation(null);
        if (exitType === ExitType.Remove) return;
        this.resetPath(false);
    }
    //#region Staircase
    onStaircaseSignal() {
        if (this.currentStaircaseNode?.isValid) return;
        this.initiateStaircase();
        this.updateTarget();
        if (this.currentStaircaseNode) {
            this.getSubstate(PathToTargetProcedure).setCanStartStaircase(false);
        }
    }
    onReachStaircaseNode() {
        if (this.currentStaircaseNode?.isValid) this.currentStaircaseNode.remove();
        this.currentStaircaseNode = null;
        this.advanceStaircase();
        this.updateTarget();
        this.enterPathToTarget();
    }
    initiateStaircase() {
        if (!this.primaryLocation) return;
        const entityLocation = this.context.getValue(LocationVar).clone();
        if (entityLocation.y <= this.primaryLocation.y) return;
        const horizontal = new V2(this.primaryLocation.x - entityLocation.x, this.primaryLocation.z - entityLocation.z);
        const horizontalDist = horizontal.length();
        const verticalDist = entityLocation.y - this.primaryLocation.y;
        if (horizontalDist === 0) {
            // Default to walking north if directly above the primary location
            this.staircaseDirection = new V2(0, -1);
        } else {
            this.staircaseDirection = horizontal.normalize();
        }
        this.nextStaircaseStepIsDown = true;
        const start = entityLocation.clone();
        if (horizontalDist > verticalDist) {
            // More horizontal than vertical: walk toward target until hDist == vDist, then staircase
            const equalizeDist = horizontalDist - verticalDist;
            const result = this.getBestStaircaseDirection(entityLocation, equalizeDist, this.staircaseDirection);
            if (result) {
                this.staircaseDirection = result.direction;
                start.x = result.x;
                start.z = result.z;
            }
            this.staircaseLocation = start;
            this.spawnStaircaseNode(this.staircaseLocation);
        } else if (horizontalDist < verticalDist) {
            // More vertical than horizontal: overshoot past target until hDist == vDist, then staircase back
            const overshootDist = verticalDist - horizontalDist;
            const overshootOrigin = new V3(this.primaryLocation.x, start.y, this.primaryLocation.z).setDimension(overworld);
            const result = this.getBestStaircaseDirection(overshootOrigin, overshootDist, this.staircaseDirection);
            if (result) {
                this.staircaseDirection = result.direction.multiply(-1);
                start.x = result.x;
                start.z = result.z;
            }
            this.staircaseLocation = start;
            this.spawnStaircaseNode(this.staircaseLocation);
        } else {
            // hDist == vDist: start staircasing from current position
            this.staircaseLocation = start;
            this.advanceStaircase();
        }
    }
    advanceStaircase() {
        if (!this.primaryLocation || !this.staircaseLocation || !this.staircaseDirection) return;
        if (this.nextStaircaseStepIsDown) {
            this.staircaseStepDown();
        } else {
            this.staircaseStepForward();
        }
    }
    staircaseStepDown() {
        const isStillAboveTarget = this.staircaseLocation.y > this.primaryLocation.y;
        if (isStillAboveTarget) {
            this.staircaseLocation.subtract(0, 1, 0);
            this.nextStaircaseStepIsDown = false;
            this.spawnStaircaseNode(this.staircaseLocation);
        } else {
            this.clearStaircase();
        }
    }
    staircaseStepForward() {
        this.nextStaircaseStepIsDown = true;
        const remainingHorizontal = new V2(this.primaryLocation.x - this.staircaseLocation.x, this.primaryLocation.z - this.staircaseLocation.z);
        const remainingHorizontalDist = remainingHorizontal.length();
        if (remainingHorizontalDist > 1) {
            const candidateLocation = this.staircaseLocation.clone().add(this.staircaseDirection.x, 0, this.staircaseDirection.z);
            if (!BlockUtils.hasSolidGroundBelow(candidateLocation)) {
                // Can't go horizontal - try stepping down
                this.staircaseStepDown();
                return;
            }
            this.staircaseLocation = candidateLocation;
            this.spawnStaircaseNode(this.staircaseLocation);
        } else {
            // Already horizontally aligned; proceed with the next down step
            this.staircaseStepDown();
        }
    }
    getBestStaircaseDirection(origin, distance, preferred) {
        const candidates = [
            preferred,
            ...DirectionUtil.cardinalDirections
        ];
        for (const direction of candidates){
            const targetX = origin.x + direction.x * distance;
            const targetZ = origin.z + direction.z * distance;
            const targetLocation = new V3(targetX, origin.y, targetZ).setDimension(overworld);
            if (BlockUtils.hasSolidGroundBelow(targetLocation)) {
                return {
                    direction: direction,
                    x: targetX,
                    z: targetZ
                };
            }
        }
        return null;
    }
    spawnStaircaseNode(location) {
        if (!location.dimension) throw new Error("Invalid location dimension");
        if (this.currentStaircaseNode?.isValid) this.currentStaircaseNode.remove();
        if (!location.isLoaded()) return;
        const node = EntityUtil.spawnEntity("spui:node", location.grid(), location.dimension);
        EntityStore.setOwner(node, this.context.entity);
        node.setProperty("spui:node", this.nodeIndex);
        node.setProperty("spui:type", 2);
        node.addTag("spui:disabled");
        applyNodeVisibility(node);
        this.currentStaircaseNode = node;
    }
    clearStaircase() {
        if (this.currentStaircaseNode?.isValid) this.currentStaircaseNode.remove();
        this.currentStaircaseNode = null;
        this.staircaseLocation = null;
        this.staircaseDirection = null;
        this.getSubstate(PathToTargetProcedure).setCanStartStaircase(true);
    }
    async resetPath(recenter = false) {
        const entity = this.context.entity;
        if (!entity?.isValid) return;

        // AI Players toggles a custom mob component group around a short
        // Slowness lock. SimulatedPlayer cannot receive that event, and a
        // 255-amplifier effect can freeze the player longer than the reset.
        // Reproduce the handoff with the native movement controller instead.
        try { entity.getMobComponent?.("GroupComponent")?.remove?.("procedure:path_to_target"); } catch {}
        const controller = this.context.controller?.entity === entity ? this.context.controller : entity;
        try { controller?.stopMoving?.(); } catch {}
        if (controller !== entity) { try { entity.stopMoving?.(); } catch {} }

        if (recenter) {
            try {
                const feetLocation = V3.fromEntity(entity, overworld);
                feetLocation.y = Math.round(feetLocation.y);
                entity.teleport(feetLocation.grid());
            } catch { /* retain current position if recentering is unavailable */ }
        }

        await AsyncUtils.delay(1);
        if (!entity.isValid) return;
        if (recenter) this.getSubstate(PathToTargetProcedure).refreshNavigation();
    }
    /**
     * Spawns a failure node in the direction of the primary location to allow the entity to reroute
     */ spawnFailureNode() {
        this.removeAllSecondaryNodes();
        const center = this.context.getValue(LocationVar).$.grid();
        const targetDirection = this.primaryLocation.$.subtract(center).normalize();
        const perpendicularDirection = targetDirection.$.rotateYaw(Math.PI / 2);
        // Create volume from the AIP in the direction of the target
        const maxLength = PathToNodeProcedureData.FailureNodeOffsetMaxLength;
        const minOffset = perpendicularDirection.$.multiply(-maxLength);
        const maxOffset = perpendicularDirection.$.multiply(maxLength).add(targetDirection.$.multiply(maxLength));
        const nodeVolume = new Volume(minOffset, maxOffset).offset(center);
        // Get a random point in the volume
        const nodeLocation = nodeVolume.randomPoint().grid();
        nodeLocation.setDimension(overworld);
        // Ensure the node is not below the primary location to avoid issues with staircases
        if (nodeLocation.y < this.primaryLocation.y) nodeLocation.y = this.primaryLocation.y;
        // Spawn the secondary node
        this.addSecondaryNode(nodeLocation);
        // Reset the pathfinding state
        this.currentSubstate.enter();
    }
    constructor(...args){
        super(...args);
        this.timeoutDuration = PathToNodeProcedureData.TimeoutDuration;
        this.nodeIndex = -1;
        this.primaryLocation = null;
        this.withinRadius = null;
        this.canPlaceBlocks = true;
        this.canBreakBlocks = true;
        this.primaryNode = null;
        this.secondaryNodes = [];
        this.currentStaircaseNode = null;
        this.staircaseLocation = null;
        this.staircaseDirection = null;
        this.nextStaircaseStepIsDown = true;
    }
}
PathToNodeProcedure.definition = {
    identifier: "procedure:path_to_node",
    priority: PathToNodeProcedureData.Priority,
    registry,
    initialState: PathToTargetProcedure
};
PathToNodeProcedure.globalNodeIndex = 0;

