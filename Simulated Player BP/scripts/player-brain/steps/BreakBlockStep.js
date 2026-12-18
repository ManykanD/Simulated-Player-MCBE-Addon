import { world } from "@minecraft/server";
import BreakBlockStepData from "../../data/player-brain/steps/BreakBlockStepData.js";
import BlockMiningData from "../../data/BlockMiningData.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import { Step } from "../Step.js";
import { ExitType } from "../../state-skeleton/Types.js";
import { PlayerActions } from "./PlayerActions.js";
import Grid from "../../library/Grid.js";

/** Eye-to-block distance beyond which a swing can never land (the game's reach is 5). */
const REACH_LIMIT = 5;
/** How often the bot looks at the block it is mining. */
const AIM_INTERVAL = 20;
/** How long a walk gets before the route is planned again. */
const REPATH_INTERVAL = 40;
/** Walks to attempt before giving up. */
const MAX_WALKS = 4;
/** Ticks past the computed duration before the swing is started again. */
const RESTART_AFTER = 20;
/** Ticks past the computed duration before the break is forced from script. */
const STALL_GRACE_TICKS = 60;
/** Eye height of a standing player. */
const EYE_HEIGHT = 1.62;

/**
 * Break one block the way a player does.
 *
 * SimulatedPlayer.breakBlock() is a "hold the button" action: once called, the
 * block keeps being hit until it breaks, an item is used or stopBreakingBlock()
 * is called. So the step calls it once, then simply waits. (Calling it again
 * every few ticks, as an earlier version did, risks restarting the progress,
 * and passing a number where the game wants a Direction made every call throw.)
 *
 * If the block is still there well past the time it should have taken, the
 * swing is restarted once, and as a last resort the block is removed from
 * script so a stuck bot cannot freeze the brain.
 */
export class BreakBlockStep extends Step {
    static definition = {
        identifier: "step:break_block",
        priority: BreakBlockStepData.Priority
    }

    setBlock(block) {
        if (this.isActive) return;
        this.block = block;
    }
    setDropLoot(dropLoot) {
        if (this.isActive) return;
        this.dropLoot = dropLoot;
    }
    setBreakDuration(duration) {
        if (this.isActive) return;
        this.breakDuration = duration;
    }

    onEnter() {
        if (!this.block?.isValid) return this.broadcastSignal("onComplete");
        this.blockLocation = this.targetLocation();
        this.blockTypeId = this.block.typeId;
        this.fallbackUsed = false;
        this.restarted = false;
        this.mining = false;
        this.swingRefused = false;

        // Hold the best tool for this block (bare hands are fine when there is none),
        // aim at the block, then start the swing.
        const tool = InventoryHelper.getBestAvailableToolForBlock(this.block, this.context.entity);
        if (tool?.typeId && tool.typeId !== "minecraft:air") {
            PlayerActions.selectItem(this.context, tool.typeId);
        } else {
            // Empty-hand mining is a real-player action too: select an empty
            // hotbar slot in the native inventory instead of swapping to air.
            PlayerActions.selectEmptyHand(this.context);
        }
        PlayerActions.aim(this.context, this.block);

        this.walks = 0;
        this.nextWalkTick = 0;
        this.swingStart = 0;
        // Out of reach: the tick handler walks in first. Failing here would
        // re-enter the parent in the same call.
        if (this.distanceToBlock() <= REACH_LIMIT) this.startMining();
    }

    /** Walk to a reachable spot that can see the block, not into the block. */
    walkIntoReach() {
        const bot = this.context.entity;
        const stand = new Grid(bot.dimension).findMiningStand(bot.location, this.blockLocation);
        const goal = stand ? Grid.center(stand.cell) : this.blockLocation;
        try { PlayerActions.bot(this.context)?.navigateToLocation?.(goal, 1); } catch {}
    }

    onExit(_exitType) {
        // Always release the swing: it would otherwise keep hitting after the step ends.
        this.stopMining();
        if (_exitType === ExitType.Shutdown) return;
    }

    onActiveTick() {
        if (this.hasBlockChanged()) {
            this.stopMining();
            return this.broadcastSignal("onComplete");
        }

        // Still walking in. Plan once and give the walk time to finish.
        if (this.distanceToBlock() > REACH_LIMIT) {
            this.stopMining();
            if (this.activeTicks >= this.nextWalkTick) {
                if (this.walks++ >= MAX_WALKS) return this.broadcastSignal("onFailure");
                this.nextWalkTick = this.activeTicks + REPATH_INTERVAL;
                this.walkIntoReach();
            }
            return;
        }
        if (!this.mining) {
            PlayerActions.stopMovement(this.context);
            PlayerActions.aim(this.context, this.block);
            this.startMining();
        }
        if (this.activeTicks % AIM_INTERVAL === 0) PlayerActions.aim(this.context, this.block);

        // Timed from the start of the swing, so walking does not count.
        const duration = this.breakDuration || 40;
        const swinging = this.activeTicks - this.swingStart;
        if (!this.restarted && swinging >= duration + RESTART_AFTER) {
            this.restarted = true;
            this.startMining();
        }
        // Gave up on the swing. Fail the step so the parent can repath.
        if (swinging >= duration + STALL_GRACE_TICKS) {
            this.stopMining();
            return this.broadcastSignal("onFailure");
        }
    }

    targetLocation() {
        if (!this.block?.location) return null;
        return {
            x: Math.floor(this.block.location.x),
            y: Math.floor(this.block.location.y),
            z: Math.floor(this.block.location.z)
        };
    }

    /** Distance from the bot's eyes to the middle of the block. */
    distanceToBlock() {
        const loc = this.context.entity?.location;
        const target = this.blockLocation;
        if (!loc || !target) return Infinity;
        const dx = loc.x - (target.x + 0.5);
        const dy = loc.y + EYE_HEIGHT - (target.y + 0.5);
        const dz = loc.z - (target.z + 0.5);
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    /**
     * Start the swing: one breakBlock call, which keeps hitting until the block
     * breaks or stopBreakingBlock() is called.
     */
    startMining() {
        const entity = this.context.entity;
        const player = entity ?? this.context.controller;
        const target = this.blockLocation;
        if (!player || !entity || !target) return false;
        const eye = { x: entity.location.x, y: entity.location.y + EYE_HEIGHT, z: entity.location.z };
        try {
            const accepted = player.breakBlock(target, PlayerActions.faceToward(eye, target));
            if (!this.restarted) this.swingStart = this.activeTicks;
            this.mining = true;
            // "Returns true if the block at blockLocation is solid": a false answer
            // means the game will not hold the swing on it.
            this.swingRefused = accepted === false;
            return accepted !== false;
        } catch (error) {
            this.swingRefused = true;
            return false;
        }
    }

    stopMining() {
        if (!this.mining) return;
        this.mining = false;
        try {
            PlayerActions.entity(this.context)?.stopBreakingBlock?.();
        } catch {
            // Already stopped; nothing to do.
        }
    }

    hasBlockChanged() {
        if (!this.block?.isValid) return true;
        const currentTypeId = this.block.typeId;
        if (BlockMiningData.BlockValidityMap[this.blockTypeId] === currentTypeId) return false;
        return currentTypeId !== this.blockTypeId;
    }

    /**
     * Last resort for a block the engine refuses to give the player. Kept only
     * so a stuck bot cannot freeze the whole brain.
     */

    constructor(...args) {
        super(...args);
        this.block = null;
        this.blockLocation = null;
        this.blockTypeId = null;
        this.breakDuration = 0;
        this.dropLoot = true;
        this.fallbackUsed = false;
        this.restarted = false;
        this.mining = false;
        this.swingRefused = false;
    }
}
