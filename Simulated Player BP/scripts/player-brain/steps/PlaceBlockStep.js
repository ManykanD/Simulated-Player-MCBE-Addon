import { Direction, ItemStack } from "@minecraft/server";
import PlaceBlockStepData from "../../data/player-brain/steps/PlaceBlockStepData.js";
import V3 from "../../helpers/vectors/V3.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Step } from "../Step.js";
import { ExitType } from "../../state-skeleton/Types.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { PlayerActions } from "./PlayerActions.js";
import Grid from "../../library/Grid.js";

/** Using an item on these opens them instead of placing. */
const INTERACTIVE = /chest|barrel|furnace|smoker|crafting_table|_door$|trapdoor|_bed$|^minecraft:bed$|button|lever|anvil|shulker/;

/** How long to wait between placement attempts. */
const ATTEMPT_INTERVAL = 6;
/** Attempts before a native player placement is considered unsuccessful. */
const MAX_ATTEMPTS = 3;
/** Attempts allowed when placement must happen immediately, such as pillaring. */
const URGENT_MAX_ATTEMPTS = 12;

export class PlaceBlockStep extends Step {
    setPermutation(permutation) {
        if (this.isActive) return;
        this.permutation = permutation;
    }
    setLocation(location) {
        if (this.isActive) return;
        this.location = location;
    }
    setRemoveFromInventory(shouldRemove) {
        if (this.isActive) return;
        this.removeFromInventory = shouldRemove;
    }
    /**
     * Place as soon as possible and keep retrying every tick. Pillaring needs
     * this: the body is only above the block it wants to fill for a few ticks.
     */
    setUrgent(urgent) {
        if (this.isActive) return;
        this.urgent = urgent === true;
    }

    onEnter() {
        if (!this.permutation || !this.location) return this.broadcastSignal("onComplete");
        this.attempts = 0;
        this.done = false;
        this.consumed = false;
        // Aim at the face the block is placed against, once, on entry.
        const face = this.supportFaces()[0];
        if (face) PlayerActions.aim(this.context, face.point);
    }

    onExit(_exitType) {
        if (_exitType !== ExitType.Standard) return;
        try {
            this.context.entity?.releaseItem?.();
        } catch {
            // Releasing the use action is best effort.
        }
    }

    onActiveTick() {
        if (this.done) return;
        const delay = this.urgent ? 1 : PlaceBlockStepData.DelayBeforePlacing;
        const interval = this.urgent ? 1 : ATTEMPT_INTERVAL;
        const maxAttempts = this.urgent ? URGENT_MAX_ATTEMPTS : MAX_ATTEMPTS;
        const due = delay + this.attempts * interval;
        if (this.activeTicks < due) return;

        if (this.attempts >= maxAttempts) return this.broadcastSignal("onFailure");

        this.attempts++;
        if (this.placeBlockAsPlayer()) {
            this.finish();
            return;
        }
    }

    finish() {
        this.done = true;
        if (this.removeFromInventory && !this.consumed) {
            VirtualInventoryComponent.get(this.context.entity)?.removeItem?.(new ItemStack(this.permutation.type.id));
        }
        this.broadcastSignal("onComplete");
    }

    dimension() {
        return this.location?.dimension ?? this.context.entity?.dimension;
    }

    /** Solid neighbours of the target that are within reach, floor first. */
    supportFaces() {
        const bot = this.context.entity;
        if (!bot || !this.location) return [];
        const faces = Grid.placementFaces(this.dimension(), bot.location, this.location, { sight: false });
        return faces.sort((a, b) => INTERACTIVE.test(a.block.typeId) - INTERACTIVE.test(b.block.typeId));
    }

    /** Place the block with the player's own use action on a neighbouring face. */
    placeBlockAsPlayer() {
        const bot = this.context.entity;
        const permutation = this.permutation;
        const location = this.location;
        if (!bot?.useItemInSlotOnBlock || !permutation || !location) return false;

        const currentBlock = BlockUtils.fromV3(location);
        if (!currentBlock?.isValid || !BlockUtils.isOverrideable(currentBlock.permutation)) return false;
        if (this.isOccupiedByBlockingEntity(location, this.dimension())) return false;

        const slot = PlayerActions.selectItem(this.context, permutation.type.id);
        if (slot < 0) return false;

        const faces = this.supportFaces();
        if (!faces.length) return false;
        // A different face on each retry.
        const { block, face, hit, point } = faces[(this.attempts - 1) % faces.length];

        const before = PlayerActions.count(this.context, permutation.type.id);
        PlayerActions.aim(this.context, point);
        try {
            bot.useItemInSlotOnBlock(slot, block.location, Direction[face], hit);
        } catch (error) {
            console.warn("[Brain] place action failed: " + error);
            return false;
        }

        const placed = this.dimension()?.getBlock?.(location)?.typeId === permutation.type.id;
        if (placed) {
            // Survival players use up the item themselves; don't remove it twice.
            this.consumed = PlayerActions.count(this.context, permutation.type.id) < before;
            PlayerActions.playBlockPlacementAnimation(this.context);
        }
        return placed;
    }

    isOccupiedByBlockingEntity(location, dimension) {
        const entities = dimension.getEntities({
            location: location,
            volume: V3.Zero,
            excludeTypes: PlaceBlockStepData.NonBlockingEntityTypes
        });
        return entities.some((entity) => entity.id !== this.context.entity.id);
    }

    constructor(...args) {
        super(...args);
        this.urgent = false;
        this.permutation = null;
        this.location = null;
        this.removeFromInventory = true;
        this.attempts = 0;
        this.done = false;
        this.consumed = false;
    }
}
PlaceBlockStep.definition = {
    identifier: "step:place_block",
    priority: PlaceBlockStepData.Priority
};
