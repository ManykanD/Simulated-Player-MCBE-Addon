import { ItemStack } from "@minecraft/server";
import { TryPickupItemsProcedure } from "./TryPickupItemsProcedure.js";
import MineBlockProcedureData from "../../data/player-brain/procedures/MineBlockProcedureData.js";
import BlockMiningData from "../../data/BlockMiningData.js";
import V3 from "../../helpers/vectors/V3.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { BreakBlockStep } from "../steps/BreakBlockStep.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";

const registry = [SwapToItemProcedure, BreakBlockStep, TryPickupItemsProcedure];

/**
 * Mines one block. Setup is deferred by one tick to avoid deep nested state
 * transitions, so the initial child MUST remain null until setup is complete.
 */
export class MineBlockProcedure extends Procedure {
    setBlock(block) {
        if (this.isActive) return;
        this.block = block;
    }

    onEnter(memory) {
        this._pendingMemory = memory ?? null;
        this._pending = true;
        this._taskStarted = false;
    }

    onActiveTick() {
        if (!this._pending) return;
        this._pending = false;
        const memory = this._pendingMemory;
        this._pendingMemory = null;
        this.initializeMining(memory);
    }

    initializeMining(memory) {
        if (memory) this.restoreMemory(memory);
        if (!this.block) {
            this.broadcastSignal("onComplete");
            return;
        }
        if (!this.block.isValid) {
            this.broadcastSignal("onComplete");
            return;
        }
        if (BlockMiningData.RestrictedBlocks.has(this.block.typeId)) {
            this.broadcastSignal("onFailure");
            return;
        }

        const defaultItem = new ItemStack(MineBlockProcedureData.DefaultItemIdentifier);
        const foundTool = InventoryHelper.getBestAvailableToolForBlock(this.block, this.context.entity);
        const hasTool = Boolean(foundTool?.typeId && foundTool.typeId !== "minecraft:air");
        const miningTool = hasTool ? foundTool : defaultItem;
        const canHarvestBlock = BlockUtils.canHarvestBlockWithTool(this.block, miningTool);
        const miningDuration = BlockUtils.computeBreakDuration(this.block, miningTool, canHarvestBlock);
        if (miningDuration < 0) {
            this.broadcastSignal("onFailure");
            return;
        }

        // Acquire the shared mining action only after the target is validated.
        const taskManager = this.context.brain?.taskManager;
        if (taskManager) {
            const started = taskManager.start(
                "mining",
                50,
                () => this.context.entity?.stopBreakingBlock?.()
            );
            if (!started) {
                this.broadcastSignal("onFailure");
                return;
            }
            this._taskStarted = true;
        }

        // Configure the break step before entering either child. A real tool
        // is selected from the native Player inventory; with no tool, skip the
        // swap procedure entirely so the virtual hotbar is never consulted.
        const breakStep = this.getSubstate(BreakBlockStep);
        breakStep.setBlock(this.block);
        breakStep.setDropLoot(canHarvestBlock);
        breakStep.setBreakDuration(miningDuration);

        if (hasTool) {
            const swap = this.getSubstate(SwapToItemProcedure);
            swap.setItem(foundTool);
            this.setSubstate(swap);
        } else {
            this.setSubstate(breakStep);
        }
    }

    restoreMemory(memory) {
        if (this.block || !memory?.block) return;
        this.block = BlockUtils.fromV3(V3.fromSerializedLocation(memory.block));
    }

    createMemory() {
        if (!this.block?.isValid) return undefined;
        return { block: V3.fromBlock(this.block, overworld).toJSON() };
    }

    onExit() {
        if (!this._taskStarted) return;
        try { this.context.entity?.stopBreakingBlock?.(); } catch {}
        try { this.context.brain?.taskManager?.finish("mining"); } catch {}
        this._taskStarted = false;
    }

    onSubstateComplete(state) {
        if (state.is(SwapToItemProcedure)) {
            this.setSubstate(this.getSubstate(BreakBlockStep));
            return;
        }

        if (state.is(BreakBlockStep)) {
            if (this.ownDroppedItems && this.block) this.tagDroppedItemsAsOwned(this.block);
            const entity = this.context.entity;
            const isSwimming = entity?.isInWater === true || entity?.isSwimming === true;
            if (!isSwimming) {
                const pickup = this.getSubstate(TryPickupItemsProcedure);
                pickup.setDistanceType("near");
                this.setSubstate(pickup);
            } else {
                this.setSubstate(null);
                this.broadcastSignal("onComplete");
            }
            return;
        }

        if (state.is(TryPickupItemsProcedure)) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
        }
    }

    setOwnDroppedItems(value) {
        this.ownDroppedItems = Boolean(value);
    }

    tagDroppedItemsAsOwned(block) {
        const ownerTag = `simulated:owner.${this.context.entity.nameTag}`;
        let items = [];
        try {
            items = block.dimension.getEntities({
                location: block.location,
                type: "minecraft:item",
                volume: V3.Zero
            });
        } catch { return; }
        for (const item of items) {
            try { if (item.isValid) item.addTag(ownerTag); } catch {}
        }
    }

    onSubstateFailure(state) {
        if (state.is(TryPickupItemsProcedure)) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
            return;
        }
        this.broadcastSignal("onFailure");
    }

    constructor(...args) {
        super(...args);
        this.block = null;
        this.ownDroppedItems = false;
        this._pending = false;
        this._pendingMemory = null;
        this._taskStarted = false;
    }
}

MineBlockProcedure.definition = {
    identifier: "procedure:mine_block",
    priority: MineBlockProcedureData.Priority,
    registry,
    // Important: Composite.enter() enters initialState immediately after
    // onEnter(). Initialization is deferred, so don't start a child here.
    initialState: null
};
