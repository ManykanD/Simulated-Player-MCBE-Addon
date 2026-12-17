import { PathToNodeProcedure } from "../../Procedures/PathToNodeProcedure.js";
import { PlaceBlockStep } from "../../Steps/PlaceBlockStep.js";
import { SleepInBedStep } from "../../Steps/SleepInBedStep.js";
import { Routine } from "../../Routine.js";
import { BlockPermutation } from "@minecraft/server";
import BedHelper from "../../../helpers/BedHelper.js";
import V3 from "../../../helpers/vectors/V3.js";

/** Night outranks wandering, gathering and building. */
const NIGHT_SCORE = 9;
/** Do not jump straight back into bed after finishing. */
const COOLDOWN_TICKS = 40;
/** Search radius around the bot, in blocks. */
const SEARCH_RADIUS = 8;

/** Space around the bot searched for a flat spot to put a bed on. */
const PLACE_RADIUS = 3;

const registry = [
    PathToNodeProcedure,
    PlaceBlockStep,
    SleepInBedStep
];

/**
 * Sleep in a free bed at night and make it home.
 *
 * The old home system looked for a marker entity that this pack no longer ships,
 * so a bot had nowhere to sleep. A bed is a block, so the routine finds one,
 * walks to it, uses it and claims it as the respawn point.
 */
export class SleepRoutine extends Routine {
    computeScore() {
        if (this.inactiveTicks < COOLDOWN_TICKS) return 0;
        if (this.context.entity?.isSleeping) return 0;
        if (!BedHelper.isNight()) return 0;
        // A bed in the pack is as good a reason to stop as a bed on the ground.
        if (this.findBed()) return NIGHT_SCORE;
        return this.carriedBed() ? NIGHT_SCORE : 0;
    }

    /** The bed already chosen, unless it was taken or removed. */
    findBed() {
        if (this.bed && BedHelper.isBedType(this.bed.typeId) && !BedHelper.isOccupied(this.bed)) return this.bed;
        const found = BedHelper.findNearestBed(this.context.entity, SEARCH_RADIUS);
        this.bed = found?.block ?? null;
        return this.bed;
    }

    onEnter() {
        const bed = this.findBed();
        if (bed) return this.pathToBed(bed);
        // No bed nearby: put down the one in the pack, if there is one.
        if (this.placeCarriedBed()) return;
        this.broadcastSignal("onFailure");
    }

    /** The first bed item the bot is carrying, if any. */
    carriedBed() {
        const entity = this.context.entity;
        try {
            const container = entity?.getComponent?.("minecraft:inventory")?.container;
            if (!container) return undefined;
            for (let slot = 0; slot < (container.size ?? 0); slot++) {
                const item = container.getItem(slot);
                if (item?.typeId && BedHelper.isBedType(item.typeId)) return item;
            }
        } catch {
            // No inventory means no bed to place.
        }
        return undefined;
    }

    /** Flat, empty ground beside the bot for a bed. */
    findPlacementSpot() {
        const entity = this.context.entity;
        const dimension = entity?.dimension;
        if (!dimension?.getBlock) return undefined;
        const base = entity.location;
        for (let dx = -PLACE_RADIUS; dx <= PLACE_RADIUS; dx++) {
            for (let dz = -PLACE_RADIUS; dz <= PLACE_RADIUS; dz++) {
                if (dx === 0 && dz === 0) continue;
                for (let dy = -1; dy <= 1; dy++) {
                    const spot = {
                        x: Math.floor(base.x) + dx,
                        y: Math.floor(base.y) + dy,
                        z: Math.floor(base.z) + dz
                    };
                    try {
                        const ground = dimension.getBlock({ x: spot.x, y: spot.y - 1, z: spot.z });
                        const here = dimension.getBlock(spot);
                        const above = dimension.getBlock({ x: spot.x, y: spot.y + 1, z: spot.z });
                        if (!ground || !here || !above) continue;
                        if (ground.typeId === "minecraft:air") continue;
                        if (here.typeId !== "minecraft:air") continue;
                        if (above.typeId !== "minecraft:air") continue;
                        return spot;
                    } catch {
                        continue;
                    }
                }
            }
        }
        return undefined;
    }

    placeCarriedBed() {
        const bed = this.carriedBed();
        if (!bed) return false;
        const spot = this.findPlacementSpot();
        if (!spot) return false;
        let permutation;
        try {
            permutation = BlockPermutation.resolve(bed.typeId);
        } catch {
            return false;
        }
        this.placingTypeId = bed.typeId;
        const place = this.getSubstate(PlaceBlockStep);
        place.setPermutation(permutation);
        place.setLocation(spot);
        place.setRemoveFromInventory(true);
        this.setSubstate(place);
        return true;
    }

    pathToBed(bed) {
        const stand = BedHelper.standLocation(bed);
        if (!stand) return this.broadcastSignal("onFailure");
        const pathToNode = this.getSubstate(PathToNodeProcedure);
        const location = new V3(stand.x, stand.y, stand.z).setDimension(this.context.entity.dimension);
        pathToNode.setPrimaryLocation(location);
        pathToNode.setWithinRadius(2);
        pathToNode.setCanPlaceBlocks(true);
        pathToNode.setCanBreakBlocks(true);
        this.setSubstate(pathToNode);
    }

    onSubstateComplete(state) {
        if (state.is(PlaceBlockStep)) {
            // The bed is down now, so the normal search finds it.
            this.bed = null;
            const bed = this.findBed();
            if (!bed) return this.broadcastSignal("onFailure");
            return this.pathToBed(bed);
        }
        if (state.is(PathToNodeProcedure)) {
            const sleep = this.getSubstate(SleepInBedStep);
            sleep.setBed(this.bed);
            this.setSubstate(sleep);
            return;
        }
        if (state.is(SleepInBedStep)) {
            this.bed = null;
            this.broadcastSignal("onComplete");
        }
    }

    onSubstateFailure(_state) {
        this.bed = null;
        this.setSubstate(null);
        this.broadcastSignal("onFailure");
    }

    constructor(...args) {
        super(...args);
        this.bed = null;
    }
}

SleepRoutine.definition = {
    identifier: "routine:sleep",
    priority: 0,
    registry,
    initialState: null
};
