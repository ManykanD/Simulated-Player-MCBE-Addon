/**
 * Small interaction adapter for chests used by the simulated-player routines.
 * The supplied object is the native @minecraft/server-gametest SimulatedPlayer,
 * not the ArtificialPlayer wrapper. Item transfers are performed separately by the
 * inventory steps through the chest container API.
 */
export class ChestOpener {
    /**
     * @param {import('@minecraft/server-gametest').SimulatedPlayer} entity
     * @param {import('@minecraft/server').Block} chest
     */
    constructor(entity, chest) {
        this.entity = entity;
        this.chest = chest;
        this._valid = true;
    }

    get isValid() { return this._valid && !!this.entity?.isValid && !!this.chest; }

    /** Aim and interact with the chest using the native SimulatedPlayer API. */
    open() {
        if (!this.isValid) return false;
        const loc = this.chest.location;
        if (!loc) return false;
        const blockLoc = {
            x: Math.floor(loc.x),
            y: Math.floor(loc.y),
            z: Math.floor(loc.z),
        };
        try {
            this.entity.lookAt?.({ x: blockLoc.x + 0.5, y: blockLoc.y + 0.5, z: blockLoc.z + 0.5 });
        } catch { /* interaction can still be attempted */ }
        try {
            return this.entity.interactWithBlock?.(blockLoc) ?? false;
        } catch {
            return false;
        }
    }

    remove() {
        this._valid = false;
        try { this.entity?.stopInteracting?.(); } catch { /* already done */ }
        this.entity = null;
        this.chest = null;
        return true;
    }
}

export function createChestOpener(entity, chest) {
    return new ChestOpener(entity, chest);
}
