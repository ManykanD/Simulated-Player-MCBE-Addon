import SPBData from "../data/SPBData.js";
import BedHelper from "../helpers/BedHelper.js";

class HomeHelper {
    static EntityIdentifier = "simulated:home_marker";

    static getNearestHome(location, radius = 64) {
        if (!location?.dimension) return null;
        try {
            const markers = location.dimension.getEntities({
                location,
                maxDistance: radius,
                type: this.EntityIdentifier
            });
            return markers.sort((a, b) =>
                distanceSquared(a.location, location) - distanceSquared(b.location, location)
            )[0] ?? null;
        } catch {
            return null;
        }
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
