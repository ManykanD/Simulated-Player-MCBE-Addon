import CraftingHelper from "../../helpers/CraftingHelper.js";
import V3 from "../../helpers/vectors/V3.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import FarmRoutineData from "../../data/player-brain/Routines/FarmRoutineData.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { Procedure } from "../Procedure.js";
import { PlayerActions } from "../Steps/PlayerActions.js";
import { CraftItemsProcedure } from "./CraftItemsProcedure.js";
import { MineBlockProcedure } from "./MineBlockProcedure.js";
import { PathToNodeProcedure } from "./PathToNodeProcedure.js";

const CROPS = new Map([
    ["minecraft:wheat", { seed: "minecraft:wheat_seeds", matureAt: 7 }],
    ["minecraft:carrots", { seed: "minecraft:carrot", matureAt: 7 }],
    ["minecraft:potatoes", { seed: "minecraft:potato", matureAt: 7 }],
    ["minecraft:beetroot", { seed: "minecraft:beetroot_seeds", matureAt: 3 }],
    ["minecraft:beetroots", { seed: "minecraft:beetroot_seeds", matureAt: 3 }],
]);

const registry = [CraftItemsProcedure, PathToNodeProcedure, MineBlockProcedure];

export class FarmProcedure extends Procedure {
    static findNearestMatureCrop(entity, radius = FarmRoutineData.SearchRadius) {
        if (!entity?.isValid) return null;
        const dimension = entity.dimension;
        const here = entity.location;
        const centerX = Math.floor(here.x);
        const centerY = Math.floor(here.y);
        const centerZ = Math.floor(here.z);
        let nearest = null;
        let nearestDistance = Infinity;

        for (let x = centerX - radius; x <= centerX + radius; x++) {
            for (let z = centerZ - radius; z <= centerZ + radius; z++) {
                for (let y = centerY - FarmRoutineData.SearchHeight; y <= centerY + FarmRoutineData.SearchHeight; y++) {
                    let block;
                    try {
                        block = dimension.getBlock({ x, y, z });
                    } catch {
                        continue;
                    }
                    const crop = CROPS.get(block?.typeId);
                    if (!crop || !FarmProcedure.isMature(block, crop)) continue;
                    const dx = x + 0.5 - here.x;
                    const dy = y - here.y;
                    const dz = z + 0.5 - here.z;
                    const distance = dx * dx + dy * dy + dz * dz;
                    if (distance >= nearestDistance) continue;
                    nearestDistance = distance;
                    nearest = {
                        location: new V3(block.location).setDimension(dimension),
                        typeId: block.typeId,
                        seedId: crop.seed,
                    };
                }
            }
        }
        return nearest;
    }

    static isMature(block, crop = CROPS.get(block?.typeId)) {
        if (!block || !crop) return false;
        try {
            const growth = block.permutation.getState("growth");
            return typeof growth === "number" && growth >= crop.matureAt;
        } catch {
            return false;
        }
    }

    onEnter() {
                this.targetCrop = FarmProcedure.findNearestMatureCrop(this.context.entity);
        this.plantAttempts = 0;
        this.phase = "idle";
        if (!this.targetCrop) return this.finish();

        const inventory = VirtualInventoryComponent.get(this.context.entity);
        const hasHoe = ["wooden", "stone", "iron", "golden", "diamond", "netherite"]
            .some((tier) => inventory?.hasItemType(`minecraft:${tier}_hoe`));
        if (!hasHoe && CraftingHelper.canCraftItem("minecraft:wooden_hoe", this.context.entity)) {
            const crafting = this.getSubstate(CraftItemsProcedure);
            crafting.clearQueue();
            crafting.addItemToQueue("minecraft:wooden_hoe");
            crafting.setIsInHome(false);
            this.phase = "crafting_hoe";
            this.setSubstate(crafting);
            return;
        }
        this.startPathing();
    }

    onSubstateComplete(state) {
        if (state.is(CraftItemsProcedure)) {
            this.startPathing();
        } else if (state.is(PathToNodeProcedure)) {
            this.startMining();
        } else if (state.is(MineBlockProcedure)) {
            this.setSubstate(null);
            this.phase = "planting";
            this.plantAttempts = 0;
            this.nextPlantTick = this.activeTicks;
            this.tryPlantCrop();
        }
    }

    onSubstateFailure(state) {
                this.setSubstate(null);
        if (state.is(CraftItemsProcedure)) {
            this.startPathing();
            return;
        }
        this.finish();
    }

    onActiveTick() {
        if (this.phase !== "planting" || this.activeTicks < this.nextPlantTick) return;
        this.tryPlantCrop();
    }

    startPathing() {
        if (!this.targetCrop || !this.context.entity.isValid) return this.finish();
        const path = this.getSubstate(PathToNodeProcedure);
        path.setPrimaryLocation(this.targetCrop.location);
        path.setWithinRadius(3.5);
        path.setCanBreakBlocks(false);
        path.setCanPlaceBlocks(false);
        this.phase = "pathing";
        this.setSubstate(path);
    }

    startMining() {
        const block = BlockUtils.fromV3(this.targetCrop.location);
        if (!FarmProcedure.isMature(block)) return this.finish();
        const mining = this.getSubstate(MineBlockProcedure);
        mining.setBlock(block);
        this.phase = "mining";
        this.setSubstate(mining);
    }

    tryPlantCrop() {
        if (!this.targetCrop || !this.context.entity.isValid) return this.finish();
        const { location, typeId, seedId } = this.targetCrop;
        const dimension = this.context.entity.dimension;
        const blockLocation = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
        let block;
        let soil;
        try {
            block = dimension.getBlock(blockLocation);
            soil = dimension.getBlock({ x: blockLocation.x, y: blockLocation.y - 1, z: blockLocation.z });
        } catch {
            return this.finish();
        }

        if (block?.typeId === typeId) return this.finish();
        if (!block?.isAir || soil?.typeId !== "minecraft:farmland") return this.finish();
        const inventory = VirtualInventoryComponent.get(this.context.entity);
        if (!inventory?.hasItemType(seedId)) return this.finish();
        const slot = PlayerActions.selectItem(this.context, seedId);
        if (slot < 0) return this.finish();

        try {
            this.context.entity?.useItemInSlotOnBlock(slot, {
                x: blockLocation.x,
                y: blockLocation.y - 1,
                z: blockLocation.z,
            }, 1, { x: 0.5, y: 1, z: 0.5 });
        } catch {
            return this.finish();
        }

        this.plantAttempts++;
        if (dimension.getBlock(blockLocation)?.typeId === typeId || this.plantAttempts >= FarmRoutineData.MaxPlantAttempts) {
            return this.finish();
        }
        this.nextPlantTick = this.activeTicks + FarmRoutineData.PlantRetryInterval;
    }

    finish() {
        if (this.phase === "done") return;
        this.phase = "done";
        this.setSubstate(null);
        this.complete();
    }

    constructor(...args) {
        super(...args);
        this.targetCrop = null;
        this.phase = "idle";
        this.plantAttempts = 0;
        this.nextPlantTick = 0;
    }
}

FarmProcedure.definition = {
    identifier: "procedure:farm",
    priority: FarmRoutineData.Priority,
    registry,
    initialState: null,
};