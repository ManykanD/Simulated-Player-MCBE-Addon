import V3 from "./vectors/V3.js";

/** Rotation bridge for native entities and the GameTest SimulatedPlayer API. */
export default class RotationHelper {
    static lookAtLocation(entity, location) {
        if (!entity?.isValid || !location) return false;
        const x = Number(location.x), y = Number(location.y), z = Number(location.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
        const point = { x, y, z };

        // SimulatedPlayer has dedicated look controls; inherited Entity.lookAt
        // throws UnsupportedFunctionalityError for players in current runtimes.
        if (typeof entity.lookAtLocation === "function") {
            try { entity.lookAtLocation(point, "UntilMove"); return true; } catch {}
        }

        // Generic mob fallback: calculate the rotation only for non-player entities.
        try {
            const head = entity.getHeadLocation?.() ?? entity.location;
            if (!head) return false;
            const direction = new V3(point).subtract(head);
            if (direction.length() < 0.0001) return false;
            const rotation = direction.normalize().toRotation();
            if (typeof entity.setRotation === "function") {
                entity.setRotation({ x: -rotation.x, y: rotation.y });
                return true;
            }
        } catch {}

        try {
            if (typeof entity.lookAt === "function") {
                entity.lookAt(point);
                return true;
            }
        } catch {}
        return false;
    }

    static lookAtEntity(entity, target) {
        if (!entity?.isValid || !target?.isValid) return false;
        if (typeof entity.lookAtEntity === "function") {
            try { entity.lookAtEntity(target, "Continuous"); return true; } catch {}
        }
        const point = target.getHeadLocation?.() ?? target.location;
        return this.lookAtLocation(entity, point);
    }

    static lookAtBlock(entity, block) {
        if (!block?.location) return false;
        const blockLocation = {
            x: Math.floor(block.location.x),
            y: Math.floor(block.location.y),
            z: Math.floor(block.location.z)
        };
        if (typeof entity?.lookAtBlock === "function") {
            try { entity.lookAtBlock(blockLocation, "UntilMove"); return true; } catch {}
        }
        const center = new V3(blockLocation).grid();
        return this.lookAtLocation(entity, center);
    }

    static lookAtHands(entity) {
        try {
            const feet = new V3(entity.location).floor();
            const yaw = entity.getRotation?.().y ?? 0;
            const facing = V3.fromYawPitch(yaw, 0);
            const target = feet.add(facing).floor().grid();
            return this.lookAtLocation(entity, target);
        } catch {
            return false;
        }
    }
}
