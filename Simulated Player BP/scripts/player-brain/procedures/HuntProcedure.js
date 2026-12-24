import { EquipmentSlot } from "@minecraft/server";
import { HuntStep } from "../steps/HuntStep.js";
import HuntProcedureData from "../../data/player-brain/procedures/HuntProcedureData.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualEquipmentComponent from "../../inventory/VirtualEquipmentComponent.js";
import { Procedure } from "../Procedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
const registry = [
    SwapToItemProcedure,
    HuntStep
];
export class HuntProcedure extends Procedure {
    onEnter() {
                const bestWeapon = InventoryHelper.getBestAvailableWeapon(this.context.entity);
        this.swapToItem(bestWeapon);
    }
    onActiveTick() {
        if (this.activeTicks % HuntProcedureData.CheckInventoryInterval !== 0) return;
        this.trySwapToBestWeapon();
    }
    trySwapToBestWeapon() {
        const bestWeapon = InventoryHelper.getBestAvailableWeapon(this.context.entity);
        const currentWeapon = VirtualEquipmentComponent.get(this.context.entity).getSlot(EquipmentSlot.Mainhand);
        if ((bestWeapon?.typeId ?? null) !== (currentWeapon?.typeId ?? null)) this.swapToItem(bestWeapon);
    }
    swapToItem(item) {
        const swapToItem = this.getSubstate(SwapToItemProcedure);
        if (item) swapToItem.setItem(item);
        else swapToItem.setEmptyHand();
        swapToItem.setHoldDuration(0);
        this.setSubstate(swapToItem);
    }
    onSubstateComplete(state) {
        if (state.is(SwapToItemProcedure)) {
            this.setSubstate(this.getSubstate(HuntStep));
        }
    }
    onSubstateFailure(state) {
        if (state.is(SwapToItemProcedure)) return this.setSubstate(this.getSubstate(HuntStep));
        this.broadcastSignal("onFailure");
    }
}
HuntProcedure.definition = {
    identifier: "procedure:hunt",
    priority: HuntProcedureData.Priority,
    registry,
    initialState: null
};

