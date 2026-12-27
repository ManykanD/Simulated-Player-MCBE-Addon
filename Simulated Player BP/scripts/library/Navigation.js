import { system } from "@minecraft/server";
import Grid from "./Grid.js";

/**
 * Grid-based navigation for a Simulated Player.
 *
 * The native GameTest pathfinder can only plan through nearby loaded blocks,
 * so a bot far from home often gets a partial path or no path at all. This
 * library plans on the public Grid and walks the route in short segments. When
 * the goal is outside the loaded area it walks as far as the Grid can see
 * toward the goal, then plans again as new chunks load. That lets a bot return
 * to the shared home from any distance.
 *
 * The Grid and its nodes are public:
 *   bot.grid / context.grid          -> Grid instance
 *   bot.navigation / context.navigation
 *   navigation.grid.nodes / getNodeAt(location) / path
 *   globalThis.Grid / globalThis.Navigation
 */

const DEFAULTS = {
    withinRadius: 1.5,
    arrivalRadius: 1.5,
    goalReplanDistance: 1.0,
    waypointRadius: 0.85,
    waypointSpacing: 3,
    replanInterval: 20,
    requestInterval: 15,
    maxSegment: 32,
    goalJumpDistance: 8,
};

function dimensionId(dimension) {
    if (!dimension) return null;
    return typeof dimension === "string" ? dimension : dimension.id;
}

function distance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export class Navigation {
    static instances = new WeakMap();

    /** Get or create the shared Navigation for a bot, controller, or context. */
    static for(source) {
        if (!source) return null;
        const entity = source.entity ?? source;
        if (!entity?.isValid) return null;
        let navigation = Navigation.instances.get(entity);
        if (!navigation) {
            navigation = new Navigation(entity);
            Navigation.instances.set(entity, navigation);
        }
        const controller = source.controller?.entity === entity
            ? source.controller
            : (source !== entity && (typeof source.navigateToLocation === "function" || typeof source.stopMoving === "function")
                ? source
                : null);
        if (controller) navigation.controller = controller;
        return navigation;
    }

    constructor(entity, controller = null) {
        this.entity = entity;
        this.controller = controller;
        this.grid = new Grid(entity.dimension);
        this.goal = null;
        this.goalDimensionId = dimensionId(entity.dimension);
        this.withinRadius = DEFAULTS.withinRadius;
        this.speed = 1;
        this.waypoints = [];
        this.waypointIndex = 0;
        this.lastPlanTick = -Infinity;
        this.lastRequestTick = -Infinity;
        this.lastIssuedKey = null;
        this.planFailed = false;
        this.replanInterval = DEFAULTS.replanInterval;
        this.active = false;
    }

    /** Public alias for the current Grid nodes. */
    get nodes() { return this.grid.nodes; }
    getNode(key) { return this.grid.getNode(key); }
    getNodeAt(location) { return this.grid.getNodeAt(location); }
    getNeighbors(key) { return this.grid.getNeighbors(key); }
    get path() { return this.waypoints; }

    movementController() {
        if (this.controller?.entity === this.entity) return this.controller;
        return this.entity;
    }

    stopMovement() {
        const controller = this.movementController();
        try { controller?.stopMoving?.(); } catch { /* entity may be unloading */ }
        if (controller !== this.entity) {
            try { this.entity?.stopMoving?.(); } catch { /* entity may be unloading */ }
        }
    }

    issueMove(point) {
        const entity = this.entity;
        if (!entity?.isValid) return false;
        // The GameTest navigation call needs a grounded body unless swimming.
        if (entity.isOnGround === false && entity.isInWater !== true && entity.isSwimming !== true) return false;
        const controller = this.movementController();
        const move = typeof controller?.navigateToLocation === "function"
            ? controller.navigateToLocation.bind(controller)
            : (typeof entity.navigateToLocation === "function" ? entity.navigateToLocation.bind(entity) : null);
        const straight = typeof controller?.moveToLocation === "function"
            ? controller.moveToLocation.bind(controller)
            : (typeof entity.moveToLocation === "function" ? entity.moveToLocation.bind(entity) : null);
        // SimulatedPlayer navigation can refuse in deep water. Straight-line
        // movement works there, so use it for wet waypoints.
        if (straight && this.isWetMove(point) && this.tryStraightMove(straight, point)) return true;
        if (move) {
            try {
                const result = move({ x: point.x, y: point.y, z: point.z }, this.speed);
                let ok = true;
                if (result === false) ok = false;
                else if (typeof result === "number" && result !== 0) ok = false;
                else if (result?.isFullPath === false) {
                    try { ok = (result.getPath?.() ?? []).length > 0; }
                    catch { ok = false; }
                }
                if (ok) return true;
            } catch { /* try the straight move below */ }
        }
        return straight ? this.tryStraightMove(straight, point) : false;
    }

    isWetMove(point) {
        const entity = this.entity;
        try {
            if (entity.isInWater === true || entity.isSwimming === true) return true;
            const block = entity.dimension?.getBlock({
                x: Math.floor(point.x),
                y: Math.floor(point.y),
                z: Math.floor(point.z)
            });
            return block?.isLiquid === true;
        } catch {
            return false;
        }
    }

    tryStraightMove(straight, point) {
        try {
            straight({ x: point.x, y: point.y, z: point.z }, { faceTarget: false, speed: this.speed });
            return true;
        } catch {
            return false;
        }
    }

    setGoal(goal, { dimension = null, withinRadius = null, speed = null, force = false } = {}) {
        const location = goal?.location ?? goal;
        if (!location || !Number.isFinite(location.x) || !Number.isFinite(location.y) || !Number.isFinite(location.z)) {
            this.stop();
            return false;
        }
        const next = { x: location.x, y: location.y, z: location.z };
        const nextDimension = dimensionId(dimension ?? goal?.dimension ?? location.dimension ?? this.entity.dimension);
        if (withinRadius !== null && Number.isFinite(withinRadius)) this.withinRadius = withinRadius;
        if (speed !== null && Number.isFinite(speed)) this.speed = Math.max(0, Math.min(1, speed));
        const changedDimension = nextDimension && nextDimension !== this.goalDimensionId;
        const previous = this.goal;
        // A walking target changes its location every tick. Replanning for each
        // small move was the main pathfinding cost, so only a big jump resets
        // the plan now; small moves wait for the normal replan interval.
        const jumped = !previous || distance(previous, next) > DEFAULTS.goalJumpDistance;
        this.goal = next;
        if (nextDimension) this.goalDimensionId = nextDimension;
        this.active = true;
        if (force || changedDimension || jumped) {
            this.waypoints = [];
            this.waypointIndex = 0;
            this.lastPlanTick = -Infinity;
            this.lastIssuedKey = null;
            this.planFailed = false;
        }
        return true;
    }

    stop() {
        this.active = false;
        this.goal = null;
        this.waypoints = [];
        this.waypointIndex = 0;
        this.lastPlanTick = -Infinity;
        this.lastRequestTick = -Infinity;
        this.lastIssuedKey = null;
        this.planFailed = false;
        this.stopMovement();
    }

    static buildWaypoints(path, spacing = DEFAULTS.waypointSpacing) {
        if (!path?.length) return [];
        const waypoints = [];
        for (let i = spacing; i < path.length; i += spacing) waypoints.push(path[i]);
        const last = path[path.length - 1];
        const prior = waypoints[waypoints.length - 1];
        if (!prior || distance(prior, last) > 0.75) waypoints.push(last);
        return waypoints;
    }

    /** True when the body is within `radius` of the navigation goal. */
    isAtGoal(radius = null) {
        if (!this.goal || !this.entity?.isValid) return false;
        const arrival = radius ?? Math.max(0.5, Math.min(this.withinRadius ?? DEFAULTS.arrivalRadius, DEFAULTS.arrivalRadius));
        return distance(this.entity.location, this.goal) <= arrival;
    }

    plan() {
        const entity = this.entity;
        if (!entity?.isValid || !this.goal) return false;
        const start = entity.location;
        const dimension = entity.dimension;
        this.goalDimensionId = dimensionId(dimension);
        if (this.grid.dimension?.id !== dimension?.id) this.grid = new Grid(dimension);

        const goal = this.goal;
        const dx = goal.x - start.x;
        const dz = goal.z - start.z;
        const horizontal = Math.hypot(dx, dz);
        const maxStep = Math.max(8, Math.min(DEFAULTS.maxSegment, Grid.simulationDistanceBlocks - 16));
        const direct = horizontal <= maxStep && Math.hypot(horizontal, goal.y - start.y) <= maxStep;

        const segment = { x: goal.x, y: goal.y, z: goal.z };
        if (!direct) {
            const total = Math.hypot(dx, goal.y - start.y, dz) || 1;
            const scale = Math.min(maxStep, horizontal || total) / (horizontal || total);
            segment.x = start.x + dx * scale;
            segment.z = start.z + dz * scale;
            segment.y = start.y + (goal.y - start.y) * scale;
        }

        const tolerance = direct ? Math.max(1.25, Math.min(this.withinRadius, 3)) : 2;
        const node = this.grid.searchToward(start, segment, {
            tolerance,
            vertical: direct ? 3 : 8,
            radius: Math.max(16, Grid.simulationDistanceBlocks),
        });
        if (!node) {
            this.waypoints = [];
            this.waypointIndex = 0;
            return false;
        }

        const path = this.grid.pathTo(node);
        const last = path[path.length - 1];
        if (path.length <= 1 || distance(start, last) <= 0.6) {
            // The Grid could not move the body closer (goal cell is here or the
            // route is blocked). Let native pathfinding try the point directly;
            // the caller's stuck detection owns recovery.
            this.waypoints = [direct ? { ...goal } : segment];
            this.waypointIndex = 0;
            return true;
        }
        this.waypoints = Navigation.buildWaypoints(path);
        this.waypointIndex = 0;
        return this.waypoints.length > 0;
    }

    isAtWaypoint(location, waypoint) {
        const dx = location.x - waypoint.x;
        const dz = location.z - waypoint.z;
        return dx * dx + dz * dz <= DEFAULTS.waypointRadius * DEFAULTS.waypointRadius
            && Math.abs(location.y - waypoint.y) <= 1.5;
    }

    /** Call once per brain tick while a target is active. */
    tick() {
        const entity = this.entity;
        if (!entity?.isValid) {
            this.stop();
            return false;
        }
        if (!this.active || !this.goal) return false;
        const dimension = entity.dimension;
        if (this.goalDimensionId && dimensionId(dimension) !== this.goalDimensionId) return false;

        const now = system.currentTick;
        const location = entity.location;
        if (this.isAtGoal()) {
            this.waypoints = [];
            this.waypointIndex = 0;
            this.lastIssuedKey = null;
            this.stopMovement();
            return true;
        }

        const exhausted = !this.waypoints.length || this.waypointIndex >= this.waypoints.length;
        if (exhausted || now - this.lastPlanTick >= this.replanInterval) {
            if (exhausted && now - this.lastPlanTick < 1) return false;
            if (this.planFailed && now - this.lastPlanTick < this.replanInterval) return false;
            this.plan();
            this.lastPlanTick = now;
            this.lastIssuedKey = null;
            this.planFailed = this.waypoints.length === 0;
            if (this.planFailed) return false;
        }

        let waypoint = this.waypoints[this.waypointIndex];
        while (waypoint && this.isAtWaypoint(location, waypoint)) {
            this.waypointIndex++;
            waypoint = this.waypoints[this.waypointIndex];
        }
        if (!waypoint) return true;

        const key = `${Math.floor(waypoint.x * 100)},${Math.floor(waypoint.y * 100)},${Math.floor(waypoint.z * 100)}`;
        const shouldRequest = key !== this.lastIssuedKey || now - this.lastRequestTick >= DEFAULTS.requestInterval;
        if (shouldRequest) {
            this.lastRequestTick = now;
            this.lastIssuedKey = this.issueMove(waypoint) ? key : null;
        }
        return true;
    }
}

globalThis.Navigation = Navigation;
export default Navigation;
