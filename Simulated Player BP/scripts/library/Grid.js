import { VectorN } from './VectorN.js';

/** @typedef {{x:number, y:number, z:number}} Vec3 */
/** @typedef {'walk'|'jump'|'fall'|'swim'} MovementAction */
/** @typedef {{key:string, cost:number, action:MovementAction}} NeighborEdge */
/** @typedef {{id:string, cell:Vec3, origin:any, cost:number, parent:string|null, neighbors:Record<string, NeighborEdge>}} Node */

const PASSABLE = /(^minecraft:(air|water|flowing_water|short_grass|tall_grass|fern|large_fern|deadbush|vine|ladder|snow_layer|leaf_litter|reeds|seagrass)$)|torch|flower|sapling|_sign$|button|lever|rail$|pressure_plate|carpet|tulip|dandelion|poppy|orchid|allium|bluet|daisy|mushroom$|wheat$|carrots$|potatoes$|beetroot$/;
const HAZARD = /lava|fire$|magma|cactus|campfire|sweet_berry|powder_snow|wither_rose/;
const TALL = /(fence|_wall$|fence_gate)/;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const EYE = 1.62;

/** Faces of a target cell that a block can be placed against. */
export const PLACE_FACES = [
    { offset: [0, -1, 0], face: 'Up', hit: { x: 0.5, y: 1, z: 0.5 } },
    { offset: [-1, 0, 0], face: 'East', hit: { x: 1, y: 0.5, z: 0.5 } },
    { offset: [1, 0, 0], face: 'West', hit: { x: 0, y: 0.5, z: 0.5 } },
    { offset: [0, 0, -1], face: 'South', hit: { x: 0.5, y: 0.5, z: 1 } },
    { offset: [0, 0, 1], face: 'North', hit: { x: 0.5, y: 0.5, z: 0 } },
    { offset: [0, 1, 0], face: 'Down', hit: { x: 0.5, y: 0, z: 0.5 } },
];

const floor = (v) => ({ x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) });

/**
 * Block grid for Simulated Player navigation. It reads the world and records
 * which cells the bot can walk to; SimulatedPlayer still does the moving.
 */
export default class Grid {
    /** Chunk options for the simulation distance setting. */
    static SIMULATION_DISTANCE_OPTIONS = [4, 6, 8];
    /** Loaded chunk radius around the player (4, 6, or 8 chunks). */
    static simulationDistanceChunks = 4;
    /** Simulation distance in blocks (16 blocks per chunk). */
    static get simulationDistanceBlocks() { return Grid.simulationDistanceChunks * 16; }

    constructor(dimension) {
        this.dimension = dimension;
        /** @type {Map<string, Node>} */
        this.nodes = new Map();
        /** Block reads for the current search only. */
        this.blockCache = new Map();
    }

    static toKey(v) { return `${Math.floor(v.x)},${Math.floor(v.y)},${Math.floor(v.z)}`; }
    static center(cell) { return { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 }; }

    static block(dimension, x, y, z) {
        try { return dimension.getBlock({ x, y, z }) ?? null; } catch { return null; }
    }

    /** True when a player body can occupy the block. Unknown (unloaded) is false. */
    static isPassable(block) {
        if (!block) return false;
        const id = block.typeId;
        if (HAZARD.test(id)) return false;
        if (/_door$|fence_gate$/.test(id)) return block.permutation.getState('open_bit') === true;
        return block.isAir || PASSABLE.test(id);
    }

    static canStand(dimension, x, y, z) {
        const feet = this.block(dimension, x, y, z);
        const head = this.block(dimension, x, y + 1, z);
        const ground = this.block(dimension, x, y - 1, z);
        if (!this.isPassable(feet) || !this.isPassable(head) || !ground) return false;
        if (feet.isLiquid) return true;
        return !this.isPassable(ground) && !HAZARD.test(ground.typeId) && !TALL.test(ground.typeId);
    }

    get size() { return this.nodes.size; }

    /** Cached block read for the current search. */
    blockAt(x, y, z) {
        const key = `${x},${y},${z}`;
        if (this.blockCache.has(key)) return this.blockCache.get(key);
        const block = Grid.block(this.dimension, x, y, z);
        this.blockCache.set(key, block);
        return block;
    }

    /** Same rule as Grid.canStand, but reuses this search's block reads. */
    canStandAt(x, y, z) {
        const feet = this.blockAt(x, y, z);
        const head = this.blockAt(x, y + 1, z);
        const ground = this.blockAt(x, y - 1, z);
        if (!Grid.isPassable(feet) || !Grid.isPassable(head) || !ground) return false;
        if (feet.isLiquid) return true;
        return !Grid.isPassable(ground) && !HAZARD.test(ground.typeId) && !TALL.test(ground.typeId);
    }

    getNode(key) { return this.nodes.get(key); }
    getNodeAt(location) { return this.nodes.get(Grid.toKey(location)); }
    getNeighbors(key) {
        return Object.keys(this.nodes.get(key)?.neighbors ?? {}).map((k) => this.nodes.get(k)).filter(Boolean);
    }
    clear() { this.nodes.clear(); }

    addNode(cell, cost = 0, parent = null) {
        const id = Grid.toKey(cell);
        let node = this.nodes.get(id);
        if (!node) {
            const c = floor(cell);
            node = { id, cell: c, origin: VectorN(c.x + 0.5, c.y, c.z + 0.5), cost, parent, neighbors: {} };
            this.nodes.set(id, node);
        }
        return node;
    }

    connectNodes(fromKey, toKey, cost = 1, action = 'walk') {
        const from = this.nodes.get(fromKey);
        if (!from || !this.nodes.has(toKey) || fromKey === toKey) return false;
        from.neighbors[toKey] = { key: toKey, cost, action };
        return true;
    }

    /** Cells reachable in one move from a cell. */
    moves({ x, y, z }) {
        const out = [];
        const canJump = Grid.isPassable(this.blockAt(x, y + 2, z));
        // Under water the bot can swim up and down. Without these moves a path
        // to an underwater target stayed on the surface at the start depth.
        if (this.blockAt(x, y, z)?.isLiquid === true) {
            for (const dy of [1, -1]) {
                const ny = y + dy;
                if (this.blockAt(x, ny, z)?.isLiquid !== true) continue;
                if (this.canStandAt(x, ny, z)) {
                    out.push({ cell: { x, y: ny, z }, cost: 2, action: 'swim' });
                }
            }
        }
        for (const [dx, dz] of SIDES) {
            const nx = x + dx, nz = z + dz;
            const feet = this.blockAt(nx, y, nz);
            if (this.canStandAt(nx, y, nz)) {
                const swim = feet.isLiquid;
                out.push({ cell: { x: nx, y, z: nz }, cost: swim ? 3 : 1, action: swim ? 'swim' : 'walk' });
            } else if (canJump && this.canStandAt(nx, y + 1, nz)) {
                out.push({ cell: { x: nx, y: y + 1, z: nz }, cost: 2, action: 'jump' });
            } else if (Grid.isPassable(feet) && Grid.isPassable(this.blockAt(nx, y + 1, nz))) {
                for (let drop = 1; drop <= 3; drop++) {
                    if (this.canStandAt(nx, y - drop, nz)) {
                        out.push({ cell: { x: nx, y: y - drop, z: nz }, cost: 1 + drop, action: 'fall' });
                        break;
                    }
                    if (!Grid.isPassable(this.blockAt(nx, y - drop, nz))) break;
                }
            }
        }
        return out;
    }

    /**
     * Flood outwards from `start` in cost order and return the first (cheapest)
     * reachable node that satisfies `accept`, or null. When `closestTo` is set
     * and no node matches `accept`, the explored node closest to that point is
     * returned so callers can still move toward a distant goal.
     */
    search(start, accept, {
        // Enough nodes for a normal path, but a failed search does not flood the
        // whole simulation distance every replan.
        maxNodes = 100 * Grid.simulationDistanceChunks,
        radius = Grid.simulationDistanceBlocks,
        closestTo = null,
    } = {}) {
        this.clear();
        this.blockCache.clear();
        const origin = floor(start);
        // Slabs and soul sand leave the feet inside the ground block.
        if (!this.canStandAt(origin.x, origin.y, origin.z)) origin.y += 1;
        const heuristic = closestTo ? (cell) => {
            const hx = cell.x + 0.5 - closestTo.x;
            const hy = cell.y - closestTo.y;
            const hz = cell.z + 0.5 - closestTo.z;
            return Math.sqrt(hx * hx + hy * hy + hz * hz);
        } : null;
        const priority = (node) => heuristic ? node.cost + heuristic(node.cell) : node.cost;
        // Binary heap for the open list. A linear scan was too slow when a
        // failed search explored hundreds of nodes each replan.
        const open = [];
        const push = (node) => {
            const item = { node, priority: priority(node) };
            let i = open.length;
            open.push(item);
            while (i > 0) {
                const parent = (i - 1) >> 1;
                if (open[parent].priority <= item.priority) break;
                open[i] = open[parent];
                i = parent;
            }
            open[i] = item;
        };
        const pop = () => {
            const top = open[0];
            const last = open.pop();
            if (open.length > 0) {
                const length = open.length;
                let i = 0;
                while (true) {
                    let child = i * 2 + 1;
                    if (child >= length) break;
                    if (child + 1 < length && open[child + 1].priority < open[child].priority) child++;
                    if (open[child].priority >= last.priority) break;
                    open[i] = open[child];
                    i = child;
                }
                open[i] = last;
            }
            return top;
        };
        push(this.addNode(origin));
        const closed = new Set();
        let closest = null;
        let closestDistance = Infinity;
        while (open.length && closed.size < maxNodes) {
            const node = pop().node;
            if (closed.has(node.id)) continue;
            closed.add(node.id);
            if (accept?.(node.cell)) return node;
            if (closestTo) {
                const cx = node.cell.x + 0.5 - closestTo.x;
                const cy = node.cell.y - closestTo.y;
                const cz = node.cell.z + 0.5 - closestTo.z;
                const distance = cx * cx + cy * cy + cz * cz;
                if (distance < closestDistance) {
                    closestDistance = distance;
                    closest = node;
                }
            }
            for (const move of this.moves(node.cell)) {
                if (Math.abs(move.cell.x - origin.x) > radius || Math.abs(move.cell.z - origin.z) > radius) continue;
                const cost = node.cost + move.cost;
                const key = Grid.toKey(move.cell);
                let next = this.nodes.get(key);
                if (!next) {
                    next = this.addNode(move.cell, cost, node.id);
                    push(next);
                } else if (!closed.has(key) && cost < next.cost) {
                    next.cost = cost;
                    next.parent = node.id;
                    push(next);
                }
                this.connectNodes(node.id, next.id, move.cost, move.action);
            }
        }
        return closest;
    }

    /**
     * Search toward a target, accepting a standable cell close to it. If the
     * target is outside the loaded area or blocked, return the reachable cell
     * closest to it so long trips can be walked in segments.
     */
    searchToward(start, target, { tolerance = 2, vertical = 6, ...options } = {}) {
        const accept = (cell) => {
            const dx = cell.x + 0.5 - target.x;
            const dz = cell.z + 0.5 - target.z;
            return dx * dx + dz * dz <= tolerance * tolerance && Math.abs(cell.y - target.y) <= vertical;
        };
        return this.search(start, accept, { ...options, closestTo: target });
    }

    /** Route from the search start to a node, as world positions. */
    pathTo(node) {
        const path = [];
        for (let n = node; n; n = this.nodes.get(n.parent)) path.unshift(Grid.center(n.cell));
        return path;
    }

    /** True when a ray from `eye` reaches `block` before anything else solid. */
    static canSee(dimension, eye, point, block) {
        const d = { x: point.x - eye.x, y: point.y - eye.y, z: point.z - eye.z };
        const length = Math.hypot(d.x, d.y, d.z);
        if (length < 0.01) return true;
        try {
            const hit = dimension.getBlockFromRay(eye, { x: d.x / length, y: d.y / length, z: d.z / length },
                { maxDistance: length + 0.5, includeLiquidBlocks: false, includePassableBlocks: false });
            return !hit || Grid.toKey(hit.block.location) === Grid.toKey(block.location);
        } catch { return false; }
    }

    /** Support faces of `target` usable from the feet position `feet`. */
    static placementFaces(dimension, feet, target, { reach = 4.5, sight = true } = {}) {
        const t = floor(target);
        const eye = { x: feet.x, y: feet.y + EYE, z: feet.z };
        const faces = [];
        for (const { offset, face, hit } of PLACE_FACES) {
            const block = this.block(dimension, t.x + offset[0], t.y + offset[1], t.z + offset[2]);
            if (!block || block.isAir || block.isLiquid || this.isPassable(block)) continue;
            const point = { x: block.location.x + hit.x, y: block.location.y + hit.y, z: block.location.z + hit.z };
            if (Math.hypot(point.x - eye.x, point.y - eye.y, point.z - eye.z) > reach) continue;
            if (sight) {
                // The eye has to be on the outer side of the face.
                const side = -((eye.x - point.x) * offset[0] + (eye.y - point.y) * offset[1] + (eye.z - point.z) * offset[2]);
                if (side <= 0 || !this.canSee(dimension, eye, point, block)) continue;
            }
            faces.push({ block, face, hit, point });
        }
        return faces;
    }

    /** True when a body standing at `feet` would overlap the target cell. */
    static overlaps(feet, target) {
        const t = floor(target);
        return feet.x + 0.3 > t.x && feet.x - 0.3 < t.x + 1
            && feet.z + 0.3 > t.z && feet.z - 0.3 < t.z + 1
            && feet.y + 1.8 > t.y && feet.y < t.y + 1;
    }

    /** Where to walk so a block can be placed at `target`. */
    findPlacementStand(from, target) {
        return this.search(from, (cell) => {
            const feet = Grid.center(cell);
            return !Grid.overlaps(feet, target) && Grid.placementFaces(this.dimension, feet, target).length > 0;
        }, { closestTo: target });
    }

    /** Where to walk so the block at `target` can be mined. */
    findMiningStand(from, target, reach = 4.5) {
        const block = Grid.block(this.dimension, target.x, target.y, target.z);
        if (!block) return null;
        const c = { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 };
        return this.search(from, (cell) => {
            const eye = { x: cell.x + 0.5, y: cell.y + EYE, z: cell.z + 0.5 };
            return Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) <= reach
                && Grid.canSee(this.dimension, eye, c, block);
        }, { closestTo: c });
    }
}

// Public library access, matching the other script utilities on globalThis.
globalThis.Grid = Grid;
