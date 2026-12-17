import SPBData from "../data/SPBData.js";
import BedHelper from "../helpers/BedHelper.js";

class HomeHelper {
    static EntityIdentifier = "simulated:home_marker";

    static getNearestHome(location, radius = 64) {
        if (!location) return null;
        const dimension = location.dimension;
        if (!dimension) return null;
        try {
            const markers = dimension.getEntities({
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
        return feature.blocks.some(block =>
            block?.isValid !== false &&
            distanceSquared(block.location, nearestHome.location) <= SPBData.InHomeRadius ** 2
        );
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
