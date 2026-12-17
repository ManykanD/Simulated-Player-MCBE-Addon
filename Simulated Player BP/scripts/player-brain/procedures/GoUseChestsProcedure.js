import { ChestsInNearestHomeVar } from "../Context/ChestsInNearestHomeVar.js";
import { GoUseChestProcedure } from "./GoUseChestProcedure.js";
import GoUseChestsProcedureData from "../../data/player-brain/Procedures/GoUseChestsProcedureData.js";
import { Procedure } from "../Procedure.js";
const registry = [
    GoUseChestProcedure
];
export class GoUseChestsProcedure extends Procedure {
    setIntent(intent) {
        this.intent = intent;
    }
    setNeededIngredients(ingredients) {
        this.neededIngredients = ingredients;
    }
    onEnter() {
                this.remainingChests = [
            ...this.context.getValue(ChestsInNearestHomeVar)
        ];
        if (this.remainingChests.length === 0) { return this.broadcastSignal("onFailure"); }
        this.enterNextChest();
    }
    onSubstateComplete(state) {
        if (state.is(GoUseChestProcedure)) this.enterNextChest();
    }
    onSubstateFailure(state) {
                if (state.is(GoUseChestProcedure)) return this.enterNextChest();
                this.broadcastSignal("onFailure");
    }
    enterNextChest() {
        const chest = this.remainingChests.shift();
        if (!chest) return this.broadcastSignal("onComplete");
        const goUseChest = this.getSubstate(GoUseChestProcedure);
        goUseChest.setChest(chest);
        goUseChest.setIntent(this.intent);
        goUseChest.setNeededIngredients(this.neededIngredients);
        this.setSubstate(goUseChest);
    }
    constructor(...args){
        super(...args);
        this.intent = "afterCrafting";
        this.neededIngredients = [];
        this.remainingChests = [];
    }
}
GoUseChestsProcedure.definition = {
    identifier: "procedure:go_use_chests",
    priority: GoUseChestsProcedureData.Priority,
    registry,
    initialState: null
};

