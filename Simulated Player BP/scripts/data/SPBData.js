import { TicksPerSecond, WaypointTexture } from "@minecraft/server";
import { HuntStep } from "../player-brain/Steps/HuntStep.js";
import { MeleeAttackStep } from "../player-brain/Steps/MeleeAttackStep.js";
import { NavigateToTargetStep } from "../player-brain/Steps/NavigateToTargetStep.js";
import { WanderStep } from "../player-brain/Steps/WanderStep.js";
class SPBData {
}
/** The wasit level of the AI */ SPBData.WaistLevel = 1;
/** The eye level of the AI */ SPBData.EyeLevel = 1.7;
/** The number of vertical blocks occupied by the AI */ SPBData.HeightInBlocks = 2;
/** The distance to get within before considering a block reachable */ SPBData.ReachDistance = 3;
/** The radius within which to keep placed pillar blocks in memory. */ SPBData.PillarBlockInvalidationRadius = 32;
/** The maximum distance to a home marker to be considered "at home" */ SPBData.InHomeRadius = 10;
/** The number of ticks an AI can be out of water before switching to land movement */ SPBData.OutOfWaterTimeout = 0.25 * TicksPerSecond;
/** The number of ticks an AI can be in the water before malfunctioning */ SPBData.InWaterTimeout = 20 * TicksPerSecond;
/** How many ticks the entity can share a block with the player before collision is removed */ SPBData.TicksSharingBlockBeforeCollisionRemoval = 1 * TicksPerSecond;
/** The maximum distance above to search for the surface when in water */ SPBData.MaxSurfaceSearchDistance = 16;
/** The texture selector for the waypoint component
     * Values taken from https://minecraft.wiki/w/Locator_Bar
     */ SPBData.WaypointTextureSelector = {
    textureBoundsList: [
        {
            lowerBound: 0,
            texture: WaypointTexture.Square,
            upperBound: 179
        },
        {
            lowerBound: 179,
            texture: WaypointTexture.Circle,
            upperBound: 230
        },
        {
            lowerBound: 230,
            texture: WaypointTexture.SmallSquare,
            upperBound: 281
        },
        {
            lowerBound: 281,
            texture: WaypointTexture.SmallStar
        }
    ]
};
/** The steps that involve pathing */ SPBData.StepsWithPathing = [
    HuntStep,
    MeleeAttackStep,
    NavigateToTargetStep,
    WanderStep
];
/** The distance within which to tag items with the owner tag on death */ SPBData.DeathItemTaggingRadius = 3;
/** The distance from an AIP within which to show the player the onboarding tooltip */ SPBData.DistanceForOnboardingTooltip = 8;
export { SPBData as default };