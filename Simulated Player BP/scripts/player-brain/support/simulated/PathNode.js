/**
 * Script-only path node for Simulated Player.
 * No entity is spawned — pathing uses ArtificialPlayer.navigateToLocation on this.location.
 */
let nextId = 1;

export class PathNode {
    constructor(location, dimension) {
        this.id = `pathnode_${nextId++}`;
        this.location = { x: 0, y: 0, z: 0 };
        this.dimension = dimension ?? location?.dimension ?? null;
        this.owner = null;
        this._valid = true;
        this._tags = new Set();
        this.nodeComponent = Object.freeze({
            updateLocation: (next) => this.updateLocation(next),
        });
        this.updateLocation(location);
    }

    get isValid() { return this._valid; }

    updateLocation(location) {
        if (!this._valid || !location) return false;
        const { x, y, z } = location;
        if (![x, y, z].every(Number.isFinite)) return false;
        this.location.x = x;
        this.location.y = y;
        this.location.z = z;
        if (location.dimension) this.dimension = location.dimension;
        return true;
    }

    teleport(location) { return this.updateLocation(location); }

    remove() {
        if (!this._valid) return false;
        this._valid = false;
        this._tags.clear();
        return true;
    }

    addTag(tag) {
        if (!this._valid || typeof tag !== "string") return false;
        this._tags.add(tag);
        return true;
    }

    removeTag(tag) { return this._tags.delete(tag); }
    hasTag(tag) { return this._valid && this._tags.has(tag); }
    getTags() { return [...this._tags]; }

    getMobComponent(name) {
        if (!this._valid) return null;
        return name === "NodeComponent" ? this.nodeComponent : null;
    }

    getComponent(name) { return this.getMobComponent(name); }
}

export function createPathNode(location, dimension) {
    return new PathNode(location, dimension);
}
