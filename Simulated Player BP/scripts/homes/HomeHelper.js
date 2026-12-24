import SPBData from "../data/SPBData.js";
import BedHelper from "../helpers/BedHelper.js";
import { getHomeRecord, clearHomeRecord } from "../player-brain/support/simulated/HomeMarker.js";

class HomeHelper {
    static EntityIdentifier = "spui:home_marker";

    static getNearestHome(location, radius = 64) {
        if (!location?.dimension) return null;
        try {
            const markers = location.dimension.getEntities({
                location,
                maxDistance: radius,
                type: this.EntityIdentifier
            });
            if (markers.length > 0) {
                return markers.sort((a, b) =>
                    distanceSquared(a.location, location) - distanceSquared(b.location, location)
                )[0] ?? null;
            }
        } catch {
            // Fall through to the saved home record.
        }
        return this.getStoredHome(location.dimension);
    }

    /** Home location saved in the world, used when its chunk is not loaded. */
    static getStoredHome(dimension) {
        if (!dimension) return null;
        const record = getHomeRecord();
        if (!record || record.dimension !== dimension.id) return null;
        try {
            const block = dimension.getBlock({
                x: Math.floor(record.x),
                y: Math.floor(record.y),
                z: Math.floor(record.z)
            });
            if (block) {
                const isBedHead = block.permutation?.getState?.("head_piece_bit") === true;
                if (!BedHelper.isBedType(block.typeId) || !isBedHead) {
                    clearHomeRecord();
                    return null;
                }
            }
        } catch { /* chunk not loaded: trust the saved record */ }
        return {
            id: "spui:home_record",
            location: { x: record.x, y: record.y, z: record.z },
            dimension,
            isValid: true,
            isStoredHome: true
        };
    }

    static isFeatureInNearestHome(feature) {
        const nearestHome = this.getNearestHome(feature?.root);
        if (!nearestHome || !Array.isArray(feature?.blocks)) return false;
        return feature.blocks.some(block => {
            try {
                return block.distance(nearestHome.location) <= SPBData.InHomeRadius;
            } catch {
                return false;
            }
        });
    }

    static getValidHomeSpawnLocation(location) {
        const nearestHome = this.getNearestHome(location);
        if (!nearestHome) return null;
        return BedHelper.getHomeSpawnLocation(nearestHome.dimension, nearestHome.location);
    }
}

function distanceSquared(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
}

export { HomeHelper as default };
