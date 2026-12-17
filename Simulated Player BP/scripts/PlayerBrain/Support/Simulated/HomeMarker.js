import { world } from "@minecraft/server";

const STORE_KEY = "simulated:home_marker";
let cachedHome = null;
let loaded = false;

/**
 * Script home marker for Simulated Player.
 * Stores one world-wide home location — no simulated:home_marker entity.
 */
export class HomeMarker {
    /**
     * @param {string} ownerId
     * @param {{x:number,y:number,z:number}} location
     * @param {import('@minecraft/server').Dimension} dimension
     */
    constructor(ownerId, location, dimension) {
        this.id = "home_global";
        this.ownerId = ownerId;
        this.location = { x: location.x, y: location.y, z: location.z };
        this.dimension = dimension;
        this._valid = true;
    }

    get isValid() { return this._valid; }

    remove() {
        this._valid = false;
        cachedHome = null;
        world.setDynamicProperty(STORE_KEY, undefined);
        return true;
    }
}

function loadHome() {
    if (loaded) return cachedHome;
    loaded = true;

    const raw = world.getDynamicProperty(STORE_KEY);
    if (typeof raw !== "string" || raw.length === 0) return null;

    try {
        const data = JSON.parse(raw);
        if (
            typeof data.ownerId !== "string" ||
            !Number.isFinite(data.location?.x) ||
            !Number.isFinite(data.location?.y) ||
            !Number.isFinite(data.location?.z) ||
            typeof data.dimensionId !== "string"
        ) {
            throw new Error("stored home marker has an invalid shape");
        }
        cachedHome = new HomeMarker(
            data.ownerId,
            data.location,
            world.getDimension(data.dimensionId)
        );
    } catch (error) {
        console.warn(`[HomeMarker] Could not load stored home marker: ${error}`);
    }
    return cachedHome;
}

export function setHome(ownerId, location, dimension) {
    if (!ownerId || !location || !dimension) {
        throw new Error("A home marker requires an owner, location, and dimension.");
    }
    const marker = new HomeMarker(ownerId, location, dimension);
    world.setDynamicProperty(STORE_KEY, JSON.stringify({
        ownerId,
        location: marker.location,
        dimensionId: dimension.id
    }));
    cachedHome = marker;
    loaded = true;
    return marker;
}

export function getHome() {
    const marker = loadHome();
    return marker?.isValid ? marker : null;
}

export function clearHome(ownerId) {
    const marker = getHome();
    if (!marker || (ownerId && marker.ownerId !== ownerId)) return false;
    marker.remove();
    return true;
}
