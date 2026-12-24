import { EntityContext } from "../../state-skeleton/EntityContext.js";
import { ChestsInNearestHomeVar } from "./ChestsInNearestHomeVar.js";
import { CurrentTargetVar } from "./CurrentTargetVar.js";
import { HealthVar } from "./HealthVar.js";
import { HungerVar } from "./HungerVar.js";
import { LastHitByEntityVar } from "./LastHitByEntityVar.js";
import { LightLevelVar } from "./LightLevelVar.js";
import { LocationVar } from "./LocationVar.js";
import { NearbyAnimalsVar } from "./NearbyAnimalsVar.js";
import { NearbyEnemiesVar } from "./NearbyEnemiesVar.js";
import { NearbyOwnedItemsVar } from "./NearbyOwnedItemsVar.js";
import { NearestCoalFeatureVar } from "./nearest-feature/NearestCoalFeatureVar.js";
import { NearestCopperFeatureVar } from "./nearest-feature/NearestCopperFeatureVar.js";
import { NearestDiamondFeatureVar } from "./nearest-feature/NearestDiamondFeatureVar.js";
import { NearestEmeraldFeatureVar } from "./nearest-feature/NearestEmeraldFeatureVar.js";
import { NearestGoldFeatureVar } from "./nearest-feature/NearestGoldFeatureVar.js";
import { NearestIronFeatureVar } from "./nearest-feature/NearestIronFeatureVar.js";
import { NearestLapisFeatureVar } from "./nearest-feature/NearestLapisFeatureVar.js";
import { NearestRedstoneFeatureVar } from "./nearest-feature/NearestRedstoneFeatureVar.js";
import { NearestStoneFeatureVar } from "./nearest-feature/NearestStoneFeatureVar.js";
import { NearestTreeFeatureVar } from "./nearest-feature/NearestTreeFeatureVar.js";
import { NearestHomeVar } from "./NearestHomeVar.js";
import { NearestPlayerInLineOfSightVar } from "./NearestPlayerInLineOfSightVar.js";
import { NearestPlayerIsRidingVar } from "./NearestPlayerIsRidingVar.js";
import { NearestPlayerJumpingVar } from "./NearestPlayerJumpingVar.js";
import { NearestPlayerVar } from "./NearestPlayerVar.js";
import { NearestVisibleAnimalVar } from "./NearestVisibleAnimalVar.js";
import { NearestVisibleEnemyVar } from "./NearestVisibleEnemyVar.js";
import { PillarBlockLocationsVar } from "./PillarBlockLocationsVar.js";
import { ReachableCoalFeatureVar } from "./reachable-feature/ReachableCoalFeatureVar.js";
import { ReachableCopperFeatureVar } from "./reachable-feature/ReachableCopperFeatureVar.js";
import { ReachableDiamondFeatureVar } from "./reachable-feature/ReachableDiamondFeatureVar.js";
import { ReachableEmeraldFeatureVar } from "./reachable-feature/ReachableEmeraldFeatureVar.js";
import { ReachableGoldFeatureVar } from "./reachable-feature/ReachableGoldFeatureVar.js";
import { ReachableIronFeatureVar } from "./reachable-feature/ReachableIronFeatureVar.js";
import { ReachableLapisFeatureVar } from "./reachable-feature/ReachableLapisFeatureVar.js";
import { ReachableRedstoneFeatureVar } from "./reachable-feature/ReachableRedstoneFeatureVar.js";
import { ReachableStoneFeatureVar } from "./reachable-feature/ReachableStoneFeatureVar.js";
import { WaterSurfaceLevelVar } from "./WaterSurfaceLevelVar.js";
import Navigation from "../../library/Navigation.js";

/**
 * Same job as AI Players' BigBrainContext: the readings the routines score on.
 */
const registry = [
    LocationVar, HealthVar, HungerVar, LightLevelVar,
    NearbyEnemiesVar, NearestVisibleEnemyVar, LastHitByEntityVar,
    NearbyAnimalsVar, NearestVisibleAnimalVar,
    NearestPlayerVar, NearestPlayerInLineOfSightVar, NearestPlayerIsRidingVar, NearestPlayerJumpingVar,
    NearestHomeVar, ChestsInNearestHomeVar, NearbyOwnedItemsVar, CurrentTargetVar,
    NearestTreeFeatureVar, NearestStoneFeatureVar,
    NearestCoalFeatureVar, NearestCopperFeatureVar, NearestIronFeatureVar, NearestGoldFeatureVar,
    NearestDiamondFeatureVar, NearestRedstoneFeatureVar, NearestLapisFeatureVar, NearestEmeraldFeatureVar,
    ReachableCoalFeatureVar, ReachableCopperFeatureVar, ReachableIronFeatureVar, ReachableGoldFeatureVar,
    ReachableDiamondFeatureVar, ReachableRedstoneFeatureVar, ReachableLapisFeatureVar, ReachableEmeraldFeatureVar,
    ReachableStoneFeatureVar, PillarBlockLocationsVar, WaterSurfaceLevelVar
];

export class BrainContext extends EntityContext {
    constructor(entity, stateComponent) {
        super(entity, { controller: null });
        this.stateComponent = stateComponent ?? null;
        for (const VarClass of registry) {
            try { this.registerVar(VarClass); } catch (error) {
                console.warn(`[BrainContext] ${VarClass?.identifier ?? VarClass?.name}: ${error}`);
            }
        }
    }

    /** Public grid-based navigator for this bot (same instance as bot.navigation). */
    get navigation() { return Navigation.for(this); }

    /** Public Grid instance; its nodes and helpers are available to the brain. */
    get grid() { return this.navigation?.grid ?? null; }
}
