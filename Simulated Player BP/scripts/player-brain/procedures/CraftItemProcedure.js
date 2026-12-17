import { CraftStep } from "../Steps/CraftStep.js";
import CraftItemProcedureData from "../../data/player-brain/Procedures/CraftItemProcedureData.js";
import VirtualInventoryComponent from "../../inventory/VirtualInventoryComponent.js";
import { Procedure } from "../Procedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
import { TryPickupItemsProcedure } from "./TryPickupItemsProcedure.js";
const registry = [
    CraftStep,
    SwapToItemProcedure,
    TryPickupItemsProcedure
];
export class CraftItemProcedure extends Procedure {
    setItemId(itemId) {
        this.itemId = itemId;
    }
    onEnter() {
                if (!this.itemId) return this.broadcastSignal("onComplete");
        this.getSubstate(CraftStep).setItemId(this.itemId);
    }
    onSubstateComplete(state) {
        if (state.is(CraftStep)) {
            const hasDropped = this.getSubstate(CraftStep).hasDroppedCraftingResult;
            if (hasDropped) this.setSubstate(this.getSubstate(TryPickupItemsProcedure));
            else this.swapToResultItem();
        }
        if (state.is(TryPickupItemsProcedure)) {
            this.swapToResultItem();
        }
        if (state.is(SwapToItemProcedure)) {
            this.setSubstate(null);
            this.broadcastSignal("onComplete");
        }
    }
    swapToResultItem() {
        const resultStack = this.getSubstate(CraftStep).craftedResult;
        if (!resultStack) return this.fail();
        if (!VirtualInventoryComponent.get(this.context.entity).hasItemType(resultStack.typeId)) return this.fail();
        const swapToItem = this.getSubstate(SwapToItemProcedure);
        swapToItem.setItem(resultStack);
        swapToItem.setShouldScroll(false);
        swapToItem.setHoldDuration(CraftItemProcedureData.HoldItemDuration);
        this.setSubstate(swapToItem);
    }
    fail() {
        this.setSubstate(null);
                this.broadcastSignal("onFailure");
    }
    onSubstateFailure(_state) {
                this.fail();
    }
    constructor(...args){
        super(...args);
        this.itemId = null;
    }
}
CraftItemProcedure.definition = {
    identifier: "procedure:craft_item",
    priority: CraftItemProcedureData.Priority,
    registry,
    initialState: CraftStep
};

