import { world } from "@minecraft/server";
import BlockUtils from "../utils/BlockUtils.js";

/**
 * Beds, the only furniture that gives a player a home.
 *
 * The pack's old home system looked for a marker entity that no longer exists,
 * so a simulated player never had anywhere to sleep. A bed is a block, which is
 * something a player can actually find and use.
 */
export class BedHelper {
    /** Every bed block the game has, including the straw bed this pack can craft. */
    static get bedTypes() {
        return [
            "minecraft:bed",
            "minecraft:white_bed", "minecraft:orange_bed", "minecraft:magenta_bed", "minecraft:light_blue_bed",
            "minecraft:yellow_bed", "minecraft:lime_bed", "minecraft:pink_bed", "minecraft:gray_bed",
            "minecraft:light_gray_bed", "minecraft:cyan_bed", "minecraft:purple_bed", "minecraft:blue_bed",
            "minecraft:brown_bed", "minecraft:green_bed", "minecraft:red_bed", "minecraft:black_bed",
            "minecraft:straw_bed"
        ];
    }

    static isBedType(typeId) {
        return typeof typeId === "string" && this.bedTypes.includes(typeId);
    }

    /** Resolve the clicked bed half to the head half using the bed's facing state. */
    static getBedHeadBlock(block) {
        if (!this.isBedType(block?.typeId)) return null;
        try {
            if (block.permutation.getState("head_piece_bit") === true) return block;
            const direction = block.permutation.getState("direction");
            const offsets = {
                0: [0, 1],  // south
                1: [-1, 0], // west
                2: [0, -1], // north
                3: [1, 0]   // east
            };
            const offset = offsets[direction];
            if (!offset) return null;
            const candidate = block.dimension.getBlock({
                x: block.location.x + offset[0],
                y: block.location.y,
                z: block.location.z + offset[1]
            });
            return candidate?.typeId === block.typeId &&
                candidate.permutation.getState("head_piece_bit") === true ? candidate : null;
        } catch {
            return null;
        }
    }

    /** Night is when a bed is worth walking to. */
    static isNight() {
        let time = 0;
        try {
            time = world.getTimeOfDay?.() ?? (world.getAbsoluteTime() % 24000);
        } catch {
            return false;
        }
        return time >= 13000 && time <= 23000;
    }

    /** A bed with somebody in it cannot be used. */
    static isOccupied(block) {
        try {
            return block?.permutation?.getState?.("occupied_bit") === true;
        } catch {
            return false;
        }
    }

    /**
     * Nearest bed that is not occupied, searched in a slab around the bot.
     * @returns {{ block: any, location: any } | null}
     */
    static findNearestBed(entity, radius = 8) {
        if (!entity?.isValid) return null;
        const dimension = entity.dimension;
        const here = entity.location;
        let best = null;
        let bestDistance = Infinity;
        for (let y = Math.floor(here.y) - 3; y <= Math.floor(here.y) + 3; y++) {
            for (let x = Math.floor(here.x) - radius; x <= Math.floor(here.x) + radius; x++) {
                for (let z = Math.floor(here.z) - radius; z <= Math.floor(here.z) + radius; z++) {
                    let block;
                    try {
                        block = dimension.getBlock({ x, y, z });
                    } catch {
                        continue;
                    }
                    if (!block || !this.isBedType(block.typeId)) continue;
                    if (this.isOccupied(block)) continue;
                    const dx = x - here.x, dy = y - here.y, dz = z - here.z;
                    const distance = dx * dx + dy * dy + dz * dz;
                    if (distance < bestDistance) {
                        bestDistance = distance;
                        best = block;
                    }
                }
            }
        }
        if (!best) return null;
        return { block: best, location: { x: best.location.x, y: best.location.y, z: best.location.z } };
    }

    /** Somewhere to stand next to the bed. */
    static standLocation(bed) {
        const location = bed?.location;
        if (!location) return null;
        const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
        for (const [dx, dz] of offsets) {
            const candidate = { x: Math.floor(location.x) + dx, y: Math.floor(location.y), z: Math.floor(location.z) + dz };
            const block = BlockUtils.fromV3(candidate);
            if (!block) continue;
            if (!block.isAir) continue;
            return { x: candidate.x + 0.5, y: candidate.y, z: candidate.z + 0.5 };
        }
        return { x: Math.floor(location.x) + 0.5, y: Math.floor(location.y), z: Math.floor(location.z) + 0.5 };
    }

    /** A clear, supported block next to the marked bed for an AI spawn. */
    static getHomeSpawnLocation(dimension, bedLocation) {
        if (!dimension || !bedLocation) return null;
        const x = Math.floor(bedLocation.x);
        const y = Math.floor(bedLocation.y);
        const z = Math.floor(bedLocation.z);
        let bed;
        try { bed = dimension.getBlock({ x, y, z }); } catch { return null; }
        if (!this.isBedType(bed?.typeId)) return null;

        // Like AI Players: stand on the bed when there is room for head and feet.
        try {
            const feet = dimension.getBlock({ x, y: y + 1, z });
            const head = dimension.getBlock({ x, y: y + 2, z });
            if (feet?.isAir && head?.isAir) {
                return { dimension, x: x + 0.5, y: y + 1, z: z + 0.5 };
            }
        } catch { /* fall through to side spots */ }

        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const feetLocation = { x: x + dx, y, z: z + dz };
            let feet, head, ground;
            try {
                feet = dimension.getBlock(feetLocation);
                head = dimension.getBlock({ x: feetLocation.x, y: y + 1, z: feetLocation.z });
                ground = dimension.getBlock({ x: feetLocation.x, y: y - 1, z: feetLocation.z });
            } catch {
                continue;
            }
            if (!feet?.isAir || !head?.isAir || !ground) continue;
            if (BlockUtils.isOverrideable(ground.permutation)) continue;
            return {
                dimension,
                x: feetLocation.x + 0.5,
                y,
                z: feetLocation.z + 0.5
            };
        }
        return null;
    }
}

export default BedHelper;
