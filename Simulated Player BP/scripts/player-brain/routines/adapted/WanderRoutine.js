import { system } from "@minecraft/server";
import { Routine } from "../../Routine.js";
import { PathToRandomPointProcedure } from "../../Procedures/PathToRandomPointProcedure.js";
import { NearestTreeFeatureVar } from "../../Context/nearest-feature/NearestTreeFeatureVar.js";
import { LocationVar } from "../../Context/LocationVar.js";
import Volume from "../../../helpers/vectors/Volume.js";
import V3 from "../../../helpers/vectors/V3.js";

const registry = [PathToRandomPointProcedure];

/**
 * Lightweight exploration routine. It intentionally does not use the old
 * BoredProcedure, greeting, emotes, or player-follow behavior. When no nearby
 * tree is known, the bot walks short distances so the local feature scanner can
 * discover new material without sending the bot across the map.
 */
export class WanderRoutine extends Routine {
    computeScore() {
        if (this.currentSubstate) return 0.51;
        const tree = this.context.getValue(NearestTreeFeatureVar.identifier)?.feature;
        return tree ? 0 : 0.51;
    }

    onEnter() { this.startWander(); }

    onSubstateComplete() {
        // Pause one tick before choosing another local point.
        system.runTimeout(() => {
            if (this.isActive && this.context.entity?.isValid) this.startWander();
        }, 1);
    }

    onSubstateFailure() {
        this.broadcastSignal("onFailure");
    }

    startWander() {
        const path = this.getSubstate(PathToRandomPointProcedure);
        const here = this.context.getValue(LocationVar) ?? new V3(this.context.entity.location);
        // 16x16 local exploration area: small enough to keep navigation visible.
        path.setSearchVolume(new Volume(new V3(-8, -2, -8), new V3(8, 2, 8)));
        path.setOffsetInViewDirection(0);
        path.setOnSurfaceOnly(true);
        this.setSubstate(path);
    }
}

WanderRoutine.definition = {
    identifier: "routine:wander",
    priority: 0,
    registry,
    initialState: null
};
