import { world } from "@minecraft/server";

export const HOME_MARKER_TYPE = "spui:home_marker";

/**
 * Entity-backed shared home marker, matching the AI Players home system.
 * @param {any} [reference] Optional location (with x/y/z) or dimension to search near.
 */
export function getHome(reference) {
    let dimensions;
    if (reference?.dimension) {
        dimensions = [reference.dimension];
    } else if (typeof reference === "string") {
        try { dimensions = [world.getDimension(reference)]; } catch { return null; }
    } else {
        dimensions = [];
        for (const id of ["overworld", "nether", "the_end"]) {
            try { dimensions.push(world.getDimension(id)); } catch { /* skip */ }
        }
    }
    const hasPoint = reference && Number.isFinite(reference.x) && Number.isFinite(reference.y) && Number.isFinite(reference.z);
    let best = null;
    let bestDistance = Infinity;
    for (const dimension of dimensions) {
        let markers = [];
        try { markers = dimension.getEntities({ type: HOME_MARKER_TYPE }); } catch { continue; }
        for (const marker of markers) {
            if (!marker?.isValid) continue;
            if (!hasPoint) return marker;
            const dx = marker.location.x - reference.x;
            const dy = marker.location.y - reference.y;
            const dz = marker.location.z - reference.z;
            const distance = dx * dx + dy * dy + dz * dz;
            if (distance < bestDistance) {
                bestDistance = distance;
                best = marker;
            }
        }
    }
    return best;
}

export function setHome(ownerId, location, dimension) {
    if (!ownerId || !location || !dimension) {
        throw new Error("A home marker requires an owner, location, and dimension.");
    }
    clearHome();
    const markerLocation = {
        x: Math.floor(location.x) + 0.5,
        y: Math.floor(location.y) + 0.5,
        z: Math.floor(location.z) + 0.5
    };
    const marker = dimension.spawnEntity(HOME_MARKER_TYPE, markerLocation);
    try { marker.addTag("spui:home"); } catch {}
    try { marker.addTag("spui:home_owner:" + ownerId); } catch {}
    try { marker.addTag("simulated:protected"); } catch {}
    return marker;
}

export function clearHome(ownerId) {
    let removed = false;
    for (const id of ["overworld", "nether", "the_end"]) {
        let dimension;
        try { dimension = world.getDimension(id); } catch { continue; }
        let markers = [];
        try { markers = dimension.getEntities({ type: HOME_MARKER_TYPE }); } catch {}
        for (const marker of markers) {
            if (ownerId) {
                try {
                    if (!marker.hasTag("spui:home_owner:" + ownerId)) continue;
                } catch { continue; }
            }
            try { marker.remove(); removed = true; } catch {}
        }
    }
    return removed;
}
