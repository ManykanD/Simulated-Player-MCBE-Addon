import { BlockPermutation, Direction } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import BuildTorchProcedureData from "../../data/player-brain/procedures/BuildTorchProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { BuildBlockProcedure } from "./BuildBlockProcedure.js";
const registry = [
    BuildBlockProcedure
];
export class BuildTorchProcedure extends Procedure {
    onEnter(memory) {
                if (memory) this.restoreMemory(memory);
        const torchLocation = this.findValidTorchLocation();
        if (!torchLocation) {
            this.malfunction();
            return;
        }
        this.lastTorchLocation = torchLocation;
        const buildBlockProcedure = this.getSubstate(BuildBlockProcedure);
        const torch = BlockPermutation.resolve("minecraft:torch");
        buildBlockProcedure.setPermutation(torch);
        buildBlockProcedure.setLocation(torchLocation);
        buildBlockProcedure.setRemoveFromInventory(true);
        buildBlockProcedure.setDelayAfterHolding(BuildTorchProcedureData.DelayAfterHolding);
    }
    restoreMemory(memory) {
        if (memory.lastTorchLocation) {
            this.lastTorchLocation = V3.fromSerializedLocation(memory.lastTorchLocation);
        }
    }
    createMemory() {
        return {
            lastTorchLocation: this.lastTorchLocation ? this.lastTorchLocation.toJSON() : null
        };
    }
    onActiveTick() {
        if (this.activeTicks > BuildTorchProcedureData.TimeoutTicks) {
            this.malfunction();
        }
    }
    findValidTorchLocation() {
        const entity = this.context.entity;
        const entityLocation = this.context.getValue(LocationVar).$.grid();
        const forward = new V3(entity.getViewDirection()).setAxis("y", 0).dominant().normalize();
        const right = new V3(-forward.z, 0, forward.x);
        const left = new V3(forward.z, 0, -forward.x);
        const up = V3.fromDirection(Direction.Up);
        const down = V3.fromDirection(Direction.Down);
        const exclude = this.lastTorchLocation ? this.lastTorchLocation : null;
        // Left-hand wall (elevated): 1 front + 1 left + 1 up
        let blockToPlaceOn = entityLocation.clone().add(forward).add(left).add(up);
        let blockToReplace = blockToPlaceOn.clone().add(right);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        // Left-hand wall fallback: 1 front + 1 left
        blockToPlaceOn = entityLocation.clone().add(forward).add(left);
        blockToReplace = blockToPlaceOn.clone().add(right);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        // Right-hand wall (elevated): 1 front + 1 right + 1 up
        blockToPlaceOn = entityLocation.clone().add(forward).add(right).add(up);
        blockToReplace = blockToPlaceOn.clone().add(left);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        // Right-hand wall fallback: 1 front + 1 right
        blockToPlaceOn = entityLocation.clone().add(forward).add(right);
        blockToReplace = blockToPlaceOn.clone().add(left);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        // Ground 1 block ahead
        blockToPlaceOn = entityLocation.clone().add(forward).add(down);
        blockToReplace = blockToPlaceOn.clone().add(up);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        // Ground at entity feet
        blockToPlaceOn = entityLocation.clone().add(down);
        blockToReplace = blockToPlaceOn.clone().add(up);
        if (this.canSupportTorch(blockToPlaceOn, blockToReplace) && !exclude?.equals(blockToReplace)) {
            return blockToReplace;
        }
        return null;
    }
    canSupportTorch(blockToPlaceOn, blockToReplace) {
        if (!BlockUtils.canSupportTorch(BlockUtils.fromV3(blockToPlaceOn))) return false;
        const block = BlockUtils.fromV3(blockToReplace);
        if (!BlockUtils.isOverrideable(block?.permutation)) return false;
        //Liquid is overrideable, but can't support a torch
        if (block?.isLiquid) return false;
        return true;
    }
    onSubstateFailure(_state) {
                this.malfunction();
    }
    malfunction() {
        //TODO play malfunction animation
                this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.lastTorchLocation = null;
    }
}
BuildTorchProcedure.definition = {
    identifier: "procedure:build_torch",
    priority: BuildTorchProcedureData.Priority,
    registry,
    initialState: BuildBlockProcedure
};

