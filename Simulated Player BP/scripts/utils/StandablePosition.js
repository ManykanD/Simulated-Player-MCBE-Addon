import Grid from "../library/Grid.js";

/**
 * Shared helper for finding positions a SimulatedPlayer can actually stand on.
 *
 * Used for two things:
 *  1. Placing path node markers on walkable ground next to their feature
 *     (e.g. a tree's root block sits inside the trunk — the pathfinder can
 *     never path INTO it, so the marker is spawned beside the trunk instead).
 *  2. GroupComponent's navigation fallback, which walks the bot to the closest
 *     standable spot next to an unreachable goal.
 */

/** True when a simulated player can stand at this block position. */
export function isStandablePosition(dimension, x, y, z) {
    return Grid.canStand(dimension, x, y, z);
}

/**
 * Find the closest standable block position next to a goal that may sit inside
 * solid blocks. Scans a small ring around the goal so the native pathfinder
 * gets a reachable target. Returns block coordinates (integers), or null when
 * nothing standable is nearby.
 *
 * @param {Dimension} dimension
 * @param {{x: number, y: number, z: number}} goal
 * @param {object} [options]
 * @param {number} [options.maxRadius=2] horizontal search radius
 * @returns {{x: number, y: number, z: number} | null}
 */
export function findStandableNear(dimension, goal, { maxRadius = 2 } = {}) {
    if (!dimension?.getBlock) return null;
    const gx = Math.floor(goal.x), gy = Math.floor(goal.y), gz = Math.floor(goal.z);
    // A goal that is already standable is the answer.
    if (isStandablePosition(dimension, gx, gy, gz)) return { x: gx, y: gy, z: gz };
    const candidates = [];
    for (let dy = 1; dy >= -1; dy--) {
        for (let dx = -maxRadius; dx <= maxRadius; dx++) {
            for (let dz = -maxRadius; dz <= maxRadius; dz++) {
                const x = gx + dx, y = gy + dy, z = gz + dz;
                if (!isStandablePosition(dimension, x, y, z)) continue;
                const ex = goal.x - (x + 0.5), ey = goal.y - (y + 0.5), ez = goal.z - (z + 0.5);
                candidates.push({ x, y, z, dist: ex * ex + ey * ey + ez * ez });
            }
        }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0];
}
