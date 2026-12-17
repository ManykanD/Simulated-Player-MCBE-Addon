import { ItemStack } from "@minecraft/server";
import { LocationVar } from "../context/LocationVar.js";
import BuildBlockProcedureData from "../../data/player-brain/procedures/BuildBlockProcedureData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import BlockUtils from "../../utils/BlockUtils.js";
import { PlaceBlockStep } from "../steps/PlaceBlockStep.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
const registry = [
    SwapToItemProcedure,
    PlaceBlockStep
];
export class BuildBlockProcedure extends Procedure {
    setPermutation(permutation) {
        if (this.isActive) return;
        this.permutation = permutation;
    }
    setLocation(location) {
        if (this.isActive) return;
        this.location = location;
    }
    setUrgent(urgent) {
        if (this.isActive) return;
        this.urgent = urgent === true;
    }
    setDelayAfterHolding(delay) {
        if (this.isActive) return;
        this.delayAfterHolding = delay;
    }
    setRemoveFromInventory(shouldRemove) {
        if (this.isActive) return;
        this.removeFromInventory = shouldRemove;
    }
    onEnter() {
                if (!this.permutation || !this.location) return this.broadcastSignal("onComplete");
        this.delayTicksRemaining = 0;
        this.hasPlacedBlock = false;
        const swapToItem = this.getSubstate(SwapToItemProcedure);
        swapToItem.setItem(new ItemStack(this.permutation.type.id));
        const placeBlockStep = this.getSubstate(PlaceBlockStep);
        placeBlockStep.setPermutation(this.permutation);
        placeBlockStep.setUrgent(this.urgent === true);
        placeBlockStep.setLocation(this.location);
        placeBlockStep.setRemoveFromInventory(this.removeFromInventory);
    }
    onActiveTick() {
        if (!this.location || !this.permutation) return this.broadcastSignal("onComplete");
        if (this.delayTicksRemaining > 0) {
            this.delayTicksRemaining--;
            if (this.delayTicksRemaining === 0) {
                this.tryPlaceBlock();
            }
        }
    }
    tryPlaceBlock() {
        if (!this.location || !this.permutation) return this.broadcastSignal("onComplete");
        const feetLocation = this.context.getValue(LocationVar);
        const bodyLocation = feetLocation.$.add(0, 1, 0);
        const isPlacingInside = this.location.sharesBlockWith(feetLocation) || this.location.sharesBlockWith(bodyLocation);
        if (isPlacingInside && BlockUtils.isLikelySolid(this.permutation)) {
                    return this.broadcastSignal("onFailure");
        }
        this.setSubstate(this.getSubstate(PlaceBlockStep));
    }
    onSubstateComplete(state) {
        if (state.is(SwapToItemProcedure)) {
            if (this.hasPlacedBlock) {
                this.setSubstate(null);
                this.broadcastSignal("onComplete");
                return;
            }
            if (this.delayAfterHolding > 0) {
                this.setSubstate(null);
                this.delayTicksRemaining = this.delayAfterHolding;
            } else {
                this.tryPlaceBlock();
            }
        }
        if (state.is(PlaceBlockStep)) {
            this.hasPlacedBlock = true;
            const type = this.permutation?.type?.id;
            const hasItem = type && VirtualInventoryComponent.get(this.context.entity).hasItemType(type);
            if (this.removeFromInventory && !hasItem) {
                //Stop holding item if we have no more
                const swapToItem = this.getSubstate(SwapToItemProcedure);
                swapToItem.setItem(new ItemStack("minecraft:air"));
                swapToItem.setShouldScroll(false);
                swapToItem.setWarmupDuration(0);
                this.setSubstate(swapToItem);
            } else {
                this.setSubstate(null);
                this.broadcastSignal("onComplete");
            }
        }
    }
    onSubstateFailure(_state) {
                        this.broadcastSignal("onFailure");
    }
    constructor(...args){
        super(...args);
        this.permutation = null;
        this.location = null;
        this.removeFromInventory = false;
        this.delayAfterHolding = 0;
        this.delayTicksRemaining = 0;
        this.hasPlacedBlock = false;
    }
}
BuildBlockProcedure.definition = {
    identifier: "procedure:build_block",
    priority: BuildBlockProcedureData.Priority,
    registry,
    initialState: SwapToItemProcedure
};

