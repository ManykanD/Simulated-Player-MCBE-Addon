/**
 * Native script feature reacher for Simulated Player.
 * Scans nearby blocks for a feature type instead of spawning a pathfinding entity.
 * Uses dimension.getBlocks — no custom feature-reacher entity is spawned.
 */
import { BlockVolume } from "@minecraft/server";

export class FeatureReacher {
    /**
     * @param {import('@minecraft/server').Dimension} dimension
     * @param {{x:number,y:number,z:number}} origin
     * @param {string} featureType
     * @param {string[]} blockTypes
     * @param {number} [radius]
     */
    constructor(dimension, origin, featureType, blockTypes, radius = 16) {
        this.dimension = dimension;
        this.origin = origin;
        this.featureType = featureType;
        this.blockTypes = blockTypes;
        this.radius = radius;
        this._valid = true;
        this.found = [];
    }

    get isValid() {
        return this._valid;
    }

    /** Scan a cube around origin and collect matching block locations. */
    scan() {
        if (!this._valid || !this.dimension) return [];

        const o = this.origin;
        const r = this.radius;
        const from = { x: o.x - r, y: o.y - r, z: o.z - r };
        const to = { x: o.x + r, y: o.y + r, z: o.z + r };
        this.found = [];

        try {
            const volume = new BlockVolume(from, to);
            const list = this.dimension.getBlocks(volume, { includeTypes: this.blockTypes }, true);
            for (const loc of list.getBlockLocationIterator()) {
                this.found.push({ x: loc.x, y: loc.y, z: loc.z });
            }
        } catch {
            // An unloaded area can be scanned again on the next emitter pass.
        }

        return this.found;
    }

    remove() {
        this._valid = false;
        this.found = [];
        return true;
    }
}

export function createFeatureReacher(dimension, origin, featureType, blockTypes, radius) {
    return new FeatureReacher(dimension, origin, featureType, blockTypes, radius);
}
