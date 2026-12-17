import { EntityContext } from "../../StateSkeleton/EntityContext.js";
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
import { NearestCoalFeatureVar } from "./NearestFeature/NearestCoalFeatureVar.js";
import { NearestCopperFeatureVar } from "./NearestFeature/NearestCopperFeatureVar.js";
import { NearestDiamondFeatureVar } from "./NearestFeature/NearestDiamondFeatureVar.js";
import { NearestEmeraldFeatureVar } from "./NearestFeature/NearestEmeraldFeatureVar.js";
import { NearestGoldFeatureVar } from "./NearestFeature/NearestGoldFeatureVar.js";
import { NearestIronFeatureVar } from "./NearestFeature/NearestIronFeatureVar.js";
import { NearestLapisFeatureVar } from "./NearestFeature/NearestLapisFeatureVar.js";
import { NearestRedstoneFeatureVar } from "./NearestFeature/NearestRedstoneFeatureVar.js";
import { NearestStoneFeatureVar } from "./NearestFeature/NearestStoneFeatureVar.js";
import { NearestTreeFeatureVar } from "./NearestFeature/NearestTreeFeatureVar.js";
import { NearestHomeVar } from "./NearestHomeVar.js";
import { NearestPlayerInLineOfSightVar } from "./NearestPlayerInLineOfSightVar.js";
import { NearestPlayerIsRidingVar } from "./NearestPlayerIsRidingVar.js";
import { NearestPlayerJumpingVar } from "./NearestPlayerJumpingVar.js";
import { NearestPlayerVar } from "./NearestPlayerVar.js";
import { NearestVisibleAnimalVar } from "./NearestVisibleAnimalVar.js";
import { NearestVisibleEnemyVar } from "./NearestVisibleEnemyVar.js";
import { PillarBlockLocationsVar } from "./PillarBlockLocationsVar.js";
import { ReachableCoalFeatureVar } from "./ReachableFeature/ReachableCoalFeatureVar.js";
import { ReachableCopperFeatureVar } from "./ReachableFeature/ReachableCopperFeatureVar.js";
import { ReachableDiamondFeatureVar } from "./ReachableFeature/ReachableDiamondFeatureVar.js";
import { ReachableEmeraldFeatureVar } from "./ReachableFeature/ReachableEmeraldFeatureVar.js";
import { ReachableGoldFeatureVar } from "./ReachableFeature/ReachableGoldFeatureVar.js";
import { ReachableIronFeatureVar } from "./ReachableFeature/ReachableIronFeatureVar.js";
import { ReachableLapisFeatureVar } from "./ReachableFeature/ReachableLapisFeatureVar.js";
import { ReachableRedstoneFeatureVar } from "./ReachableFeature/ReachableRedstoneFeatureVar.js";
import { ReachableStoneFeatureVar } from "./ReachableFeature/ReachableStoneFeatureVar.js";
import { WaterSurfaceLevelVar } from "./WaterSurfaceLevelVar.js";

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
}
