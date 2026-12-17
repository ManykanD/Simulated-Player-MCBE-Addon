import { world } from "@minecraft/server";

export const HOME_MARKER_TYPE = "spui:home_marker";

/** Entity-backed shared home marker, matching the AI Players home system. */
export function getHome(dimensionId) {
    const dimensions = dimensionId
        ? [world.getDimension(dimensionId)]
        : ["overworld", "nether", "the_end"].map(id => world.getDimension(id));
    for (const dimension of dimensions) {
        try {
            const marker = dimension.getEntities({ type: HOME_MARKER_TYPE, closest: 1 })[0];
            if (marker?.isValid) return marker;
        } catch {}
    }
    return null;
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
                    if (!marker.hasTag("spui:home_owner:" + ownerId) && !marker.hasTag("simulated:home_owner:" + ownerId)) continue;
                } catch { continue; }
            }
            try { marker.remove(); removed = true; } catch {}
        }
    }
    return removed;
}
