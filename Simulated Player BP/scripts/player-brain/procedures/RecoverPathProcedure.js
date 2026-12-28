import { BlockPermutation, ItemStack } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import { PillarBlockLocationsVar } from "../context/PillarBlockLocationsVar.js";
import RecoverPathProcedureData from "../../data/player-brain/procedures/RecoverPathProcedureData.js";
import V3 from "../../helpers/vectors/V3.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import AsyncUtils from "../../utils/AsyncUtils.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { BuildBlockProcedure } from "./BuildBlockProcedure.js";
import { MineBlockProcedure } from "./MineBlockProcedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
import { PlayerActions } from "../steps/PlayerActions.js";
const registry = [
    MineBlockProcedure,
    BuildBlockProcedure
];
export class RecoverPathProcedure extends Procedure {
    setTarget(target) {
        if (this.isActive) return;
        this.targetLocation = target;
    }
    setCanPlaceBlocks(canPlace) {
        this.canPlaceBlocks = canPlace;
    }
    setCanBreakBlocks(canBreak) {
        this.canBreakBlocks = canBreak;
    }
    onEnter() {
        if (!this.targetLocation) return this.broadcastSignal("onComplete");
        this.recoveryFailed = false;
        const action = this.selectRecoverAction();
        this.runRecoveryAction(action);
        const duration = (this.context.entity.isInWater === true || this.context.entity.isSwimming === true) ? RecoverPathProcedureData.SwimmingSlownessDuration : RecoverPathProcedureData.SlownessDuration;
        if (duration) this.context.entity.addEffect("minecraft:slowness", duration, {
            amplifier: 255,
            showParticles: false
        });
    }
    selectRecoverAction() {
        const feetLocation = this.getFeetLocation();
        const bodyLocation = feetLocation.$.add(0, 1, 0);
        const yDiff = this.targetLocation.y - feetLocation.y;
        if (BlockUtils.isLikelySolid(BlockUtils.fromV3(bodyLocation)?.permutation)) return "free";
        if (BlockUtils.isLikelySolid(BlockUtils.fromV3(feetLocation)?.permutation)) return "free";
        if (yDiff >= RecoverPathProcedureData.PillarYThreshold) return "pillar";
        // Build across a gap first. A lower target used to pick "dig" here,
        // which mines the ground under the bot at a cliff edge instead of bridging.
        if (BlockUtils.isOverrideable(this.getBlockInFront(-1)?.permutation)) return "bridge";
        if (yDiff <= RecoverPathProcedureData.DigYThreshold) return "dig";
        if (this.findNearbyClosedDoor()) return "openDoor";
        for (const offset of RecoverPathProcedure.TunnelBlockOffsets){
            const blockInFront = this.getBlockInFront(offset.yOffset, offset.forwardMultiplier);
            if (blockInFront && BlockUtils.isLikelyNavigationBlocking(blockInFront.permutation)) return "tunnel";
        }
        return null;
    }
    async runRecoveryAction(action) {
        let wasSuccessful = false;
        switch(action){
            case "free":
                wasSuccessful = await this.runFreeAction();
                break;
            case "pillar":
                wasSuccessful = await this.runPillarAction();
                break;
            case "bridge":
                wasSuccessful = await this.runBridgeAction();
                break;
            case "dig":
                wasSuccessful = await this.runDigAction();
                break;
            case "openDoor":
                wasSuccessful = await this.runOpenDoorAction();
                break;
            case "tunnel":
                wasSuccessful = await this.runTunnelAction();
                break;
            case null:
                wasSuccessful = false;
                break;
        }
        if (!this.context.entity.isValid) return;
        this.setSubstate(null);
        if (wasSuccessful && !this.recoveryFailed) {
            this.broadcastSignal("onComplete");
            return;
        }
        this.broadcastSignal("onFailure");
    }
    async runFreeAction() {
        const feetLocation = this.getFeetLocation();
        const blocks = [
            BlockUtils.fromV3(feetLocation),
            BlockUtils.fromV3(feetLocation.$.add(0, 1, 0))
        ];
        for (const b of blocks){
            if (!b || !BlockUtils.isLikelySolid(b.permutation)) continue;
            const mineSucceeded = await this.waitForMineBlock(b);
            if (!mineSucceeded) return false;
        }
        return true;
    }
    async runPillarAction() {
        if (!this.canPlaceBlocks) return false;
        const entity = this.context.entity;
        const feetLocation = this.getFeetLocation();
        feetLocation.y = Math.round(feetLocation.y);
        // Destroy obstructing blocks from top to bottom
        const blocks = [
            BlockUtils.fromV3(feetLocation.$.add(0, 2, 0)),
            BlockUtils.fromV3(feetLocation.$.add(0, 1, 0)),
            BlockUtils.fromV3(feetLocation.$.add(0, 0, 0))
        ];
        let hasMined = false;
        for (const b of blocks){
            if (!this.canBreakBlocks) return false;
            if (!BlockUtils.isMineable(b)) continue;
            const mineSucceeded = await this.waitForMineBlock(b);
            if (!mineSucceeded) return false;
            hasMined = true;
        }
        if (hasMined) await AsyncUtils.delay(RecoverPathProcedureData.PillarJumpDelay);
        if (!entity.isValid) return false;
        this.centerEntity();
        PlayerActions.jump(this.context);
        let ticksSinceJump = 0;
        const didRise = await AsyncUtils.waitForConditionWithTimeout(()=>{
            if (!entity.isValid || entity.location.y >= feetLocation.y + 1) return true;
            ticksSinceJump++;
            if (ticksSinceJump >= RecoverPathProcedureData.PillarPulseInterval) {
                ticksSinceJump = 0;
                PlayerActions.jump(this.context);
            }
            return false;
        }, RecoverPathProcedureData.PillarBlockPlaceMaxWait);
        if (!entity.isValid || !didRise || entity.location.y < feetLocation.y + 1) {
            console.warn("[Brain] pillar recovery could not jump high enough to place a block");
            return false;
        }
        const pathingBlock = this.getPathingBlockPermutation(false);
        const placed = await this.waitForBuildBlock(pathingBlock, feetLocation, true);
        if (placed) this.context.getValue(PillarBlockLocationsVar).push(feetLocation);
        return placed;
    }
    async runBridgeAction() {
        if (!this.canPlaceBlocks) return false;
        const entity = this.context.entity;
        for (let attempt = 0; attempt < 2; attempt++) {
            const feetLocation = this.getFeetLocation();
            const forward = this.getForwardDirection();
            const bridgeLocation = feetLocation.$.add(forward).subtract(0, 1, 0);
            const currentBlock = BlockUtils.fromV3(bridgeLocation);
            if (!BlockUtils.isOverrideable(currentBlock?.permutation)) return true;
            const pathingBlock = this.getPathingBlockPermutation(true);
            // Anchor the bot in the middle of its own block. A bot stopped at an
            // edge can be off-centre or still sliding, so the support face behind
            // the gap falls out of reach and the player placement action fails.
            this.centerEntity();
            await AsyncUtils.delay(1);
            if (!entity.isValid) return false;
            const placed = await this.waitForBuildBlock(pathingBlock, bridgeLocation);
            if (placed) {
                this.context.getValue(PillarBlockLocationsVar).push(bridgeLocation);
                return true;
            }
            if (!entity.isValid) return false;
            // Try again from the block centre after a failed placement.
            this.recoveryFailed = false;
        }
        return false;
    }
    async runDigAction() {
        if (!this.canBreakBlocks) return false;
        const feetLocation = this.getFeetLocation();
        const belowBlock = BlockUtils.fromV3(feetLocation.$.add(0, -1, 0));
        this.centerEntity();
        if (!BlockUtils.isMineable(belowBlock)) return true;
        return this.waitForMineBlock(belowBlock);
    }
    async runTunnelAction() {
        if (!this.canBreakBlocks) return false;
        for (const offset of RecoverPathProcedure.TunnelBlockOffsets){
            const block = this.getBlockInFront(offset.yOffset, offset.forwardMultiplier);
            if (!block || !BlockUtils.isLikelyNavigationBlocking(block.permutation)) continue;
            const result = await this.waitForMineBlock(block);
            if (!result) return false;
        }
        return true;
    }
    async runOpenDoorAction() {
        const door = this.findNearbyClosedDoor();
        if (!door) return false;
        this.openDoor(door);
        return true;
    }
    // #region Utils
    async waitForMineBlock(block) {
        if (!this.context.entity.isValid) return false;
        this.setSubstate(null);
        const mineBlock = this.getSubstate(MineBlockProcedure);
        mineBlock.setBlock(block);
        const onComplete = mineBlock.waitForSignal("onComplete").then(()=>true);
        const onFailure = mineBlock.waitForSignal("onFailure").then(()=>false);
        this.setSubstate(mineBlock);
        return Promise.race([
            onComplete,
            onFailure
        ]);
    }
    async waitForBuildBlock(permutation, location, isInstant = false) {
        if (!this.context.entity.isValid) return false;
        this.setSubstate(null);
        const buildBlock = this.getSubstate(BuildBlockProcedure);
        buildBlock.setPermutation(permutation);
        buildBlock.setLocation(location);
        buildBlock.setRemoveFromInventory(true);
        buildBlock.setUrgent(true); // pillaring and bridging cannot walk elsewhere
        if (isInstant) {
            const swapToItem = buildBlock.getSubstate(SwapToItemProcedure);
            swapToItem.setHoldDuration(0);
            swapToItem.setShouldScroll(false);
            buildBlock.setDelayAfterHolding(0);
        }
        const onComplete = buildBlock.waitForSignal("onComplete").then(()=>true);
        const onFailure = buildBlock.waitForSignal("onFailure").then(()=>false);
        this.setSubstate(buildBlock);
        return Promise.race([
            onComplete,
            onFailure
        ]);
    }
    getPathingBlockPermutation(isBridging) {
        const entity = this.context.entity;
        const pathingItem = InventoryHelper.getBestAvailablePathingBlock(entity, isBridging);
        if (pathingItem) return BlockPermutation.resolve(pathingItem.typeId);
        // Always add dirt to inventory if none found to avoid blocking
        const virtualInventory = VirtualInventoryComponent.get(entity);
        const backupItem = new ItemStack("minecraft:dirt", 32);
        virtualInventory.giveItem(backupItem);
        const newItem = virtualInventory.findItemType(backupItem.typeId);
        if (newItem) return BlockPermutation.resolve(newItem.typeId);
        //Adding dirt failed, inventory was full
        return BlockPermutation.resolve("minecraft:dirt");
    }
    onSubstateFailure(_state) {
        this.recoveryFailed = true;
    }
    getForwardDirection() {
        const feetLocation = this.getFeetLocation();
        const toTarget = this.targetLocation.clone().subtract(feetLocation);
        return toTarget.setAxis("y", 0).dominant().normalize();
    }
    findNearbyClosedDoor() {
        const feetLocation = this.getFeetLocation();
        for (const offset of RecoverPathProcedure.NearbyDoorOffsets){
            const block = BlockUtils.fromV3(feetLocation.$.add(offset));
            if (!this.isOpenableDoorBlock(block)) continue;
            if (!this.isDoorOpen(block)) return block;
        }
        return null;
    }
    isOpenableDoorBlock(block) {
        if (!block?.isValid) return false;
        const type = block.typeId;
        if (type === "minecraft:iron_door") return false;
        return type.endsWith("_door") || type.endsWith("fence_gate");
    }
    isDoorOpen(block) {
        const permutation = block.permutation;
        const openBit = permutation.getState("open_bit");
        return openBit;
    }
    openDoor(block) {
        const updatedPermutation = block.permutation.withState("open_bit", true);
        block.setPermutation(updatedPermutation);
        if (block.typeId.endsWith("_door")) {
            block.dimension.playSound("open.wooden_door", block.location);
        } else if (block.typeId.endsWith("fence_gate")) {
            block.dimension.playSound("open.fence_gate", block.location);
        }
    }
    getBlockInFront(yOffset, forwardMultiplier = 1) {
        const feetLocation = this.getFeetLocation();
        const forward = this.getForwardDirection().multiply(forwardMultiplier);
        const offsetLocation = feetLocation.$.add(forward).add(0, yOffset, 0);
        return BlockUtils.fromV3(offsetLocation) ?? null;
    }
    getFeetLocation() {
        const feetLocation = this.context.getValue(LocationVar).clone();
        // Round in case they are on a non-full block, e.g. a chest
        feetLocation.y = Math.round(feetLocation.y);
        return feetLocation;
    }
    centerEntity() {
        const entity = this.context.entity;
        const location = this.getFeetLocation().grid();
        // SimulatedPlayer rejects keepVelocity on teleport.
        try {
            entity.teleport(location);
        } catch {
            // Already gone or chunk unloaded.
        }
    }
    constructor(...args){
        super(...args);
        this.recoveryFailed = false;
        this.canPlaceBlocks = true;
        this.canBreakBlocks = true;
    }
}
RecoverPathProcedure.definition = {
    identifier: "procedure:recover_path",
    priority: RecoverPathProcedureData.Priority,
    registry,
    initialState: null
};
RecoverPathProcedure.TunnelBlockOffsets = [
    {
        yOffset: 0,
        forwardMultiplier: 1
    },
    {
        yOffset: 1,
        forwardMultiplier: 1
    },
    {
        yOffset: 0,
        forwardMultiplier: 1.25
    },
    {
        yOffset: 1,
        forwardMultiplier: 1.25
    }
];
//Look for closed doors in the block the entity is in or neighbouring blocks
RecoverPathProcedure.NearbyDoorOffsets = [
    new V3(0, 0, 0),
    new V3(1, 0, 0),
    new V3(-1, 0, 0),
    new V3(0, 0, 1),
    new V3(0, 0, -1),
    new V3(0, 1, 0),
    new V3(1, 1, 0),
    new V3(-1, 1, 0),
    new V3(0, 1, 1),
    new V3(0, 1, -1)
];

