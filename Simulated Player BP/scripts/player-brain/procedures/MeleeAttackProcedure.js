import { EquipmentSlot } from "@minecraft/server";
import { MeleeAttackStep } from "../steps/MeleeAttackStep.js";
import MeleeAttackProcedureData from "../../data/player-brain/procedures/MeleeAttackProcedureData.js";
import InventoryHelper from "../../inventory/InventoryHelper.js";
import VirtualEquipmentComponent from "../../inventory/VirtualEquipmentComponent.js";
import { Procedure } from "../Procedure.js";
import { SwapToItemProcedure } from "./SwapToItemProcedure.js";
const registry = [
    SwapToItemProcedure,
    MeleeAttackStep
];
export class MeleeAttackProcedure extends Procedure {
    onEnter() {
                const bestWeapon = InventoryHelper.getBestAvailableWeapon(this.context.entity);
        this.swapToItem(bestWeapon);
    }
    onActiveTick() {
        if (this.activeTicks % MeleeAttackProcedureData.CheckInventoryInterval !== 0) return;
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
            this.setSubstate(this.getSubstate(MeleeAttackStep));
        }
    }
    onSubstateFailure(_state) {
                        this.broadcastSignal("onFailure");
    }
}
MeleeAttackProcedure.definition = {
    identifier: "procedure:melee_attack",
    priority: MeleeAttackProcedureData.Priority,
    registry,
    initialState: null
};

