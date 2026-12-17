import { world } from "@minecraft/server";
import { system } from "@minecraft/server";
import { GoMiningProcedure } from "../../player-brain/procedures/GoMiningProcedure.js";
import FeatureCacheData from "../../data/FeatureCacheData.js";
import V3 from "../../helpers/vectors/V3.js";
import AbstractMobComponent from "../../mob-components/AbstractMobComponent.js";
import { createFeatureReacher } from "../../player-brain/support/simulated/FeatureReacher.js";
import FeatureCache from "../FeatureCache.js";
class FeatureReacherEmitterComponent extends AbstractMobComponent {
    getCurrentFeatureTypes() {
        for (const state of this.goMiningProcedures){
            if (!state.isActive) continue;
            return state.getCurrentFeatureTypes();
        }
        return [];
    }
    process() {
        this.purgeExpiredFeatures();
        const featureTypes = this.getCurrentFeatureTypes();
        const hasFeatureTypes = featureTypes.length > 0;
        const didGainFeatureTypes = !this.hasFeatureTypes && hasFeatureTypes;
        this.hasFeatureTypes = hasFeatureTypes;
        if (!this.hasFeatureTypes) return;
        if (didGainFeatureTypes) return this.emitReachers(featureTypes);
        if (system.currentTick % FeatureCacheData.FeatureReacherEmitterInterval === 0) this.emitReachers(featureTypes);
    }
    purgeExpiredFeatures() {
        const expirationTime = system.currentTick - FeatureCacheData.ReachableFeatureExpiration;
        for (const [featureType, entries] of this.reachableFeatures){
            for (const [id, { feature, lastUpdate }] of entries){
                if (feature.isRemoved || lastUpdate < expirationTime) entries.delete(id);
            }
            if (entries.size === 0) this.reachableFeatures.delete(featureType);
        }
    }
    forceEmitAllReachers() {
        this.emitReachers(this.allFeatureReacherTypes);
    }
    emitReachers(featureTypes) {
        if (!this.entity.isValid) return;
        const location = V3.fromEntity(this.entity, true);
        const dimension = location.dimension;
        const rotation = this.entity.getRotation();
        const forwardVector = V3.fromYawPitch(rotation.y, rotation.x);
        // Spawn nodes in front of the entity
        const spawnLocation = location.add(forwardVector.multiply(1));
        if (!spawnLocation.isLoaded()) return;
        for (const featureType of featureTypes){
            const featureTypeObj = FeatureCache.getFeatureType(featureType);
            const blockTypes = featureTypeObj?.searchBlockTypes ?? [];
            if (blockTypes.length === 0) continue;
            // Same job as AI Players' feature_reacher: scan nearby and register.
            const reacher = createFeatureReacher(dimension, spawnLocation, featureType, blockTypes, FeatureCacheData.FeatureReacherBlockSearchRadius);
            const found = reacher.scan();
            for (const blockLoc of found) {
                const vector = new V3(blockLoc.x, blockLoc.y, blockLoc.z).setDimension(dimension);
                // Match AIP's FeatureReacherComponent lookup order: already-cached
                // features first, then lazy features (especially stone), then process
                // a normal feature block locally if the background scanner has not yet
                // reached this subchunk.
                let feature = FeatureCache.getFeatureAtLocation(vector);
                if (!feature) feature = FeatureCache.getLazyFeatureAtLocation(vector);
                if (!feature) feature = FeatureCache.tryProcessBlockAt(vector) ?? FeatureCache.getFeatureAtLocation(vector);
                if (feature) this.addReachableFeature(featureType, feature);
            }
        }
    }
    addReachableFeature(featureType, feature) {
        let entries = this.reachableFeatures.get(featureType);
        if (!entries) {
            entries = new Map();
            this.reachableFeatures.set(featureType, entries);
        }
        entries.set(feature.id, {
            feature,
            lastUpdate: system.currentTick
        });
    }
    getReachableFeatures(featureType) {
        const entries = this.reachableFeatures.get(featureType);
        if (!entries) return [];
        const features = [];
        for (const { feature } of entries.values()){
            if (!feature.isRemoved) features.push(feature);
        }
        return features;
    }
    constructor(entity){
        super(entity, 1);
        this.allFeatureReacherTypes = [
            "coal",
            "copper",
            "iron",
            "diamond",
            "redstone",
            "lapis",
            "emerald",
            "stone"
        ];
        this.reachableFeatures = new Map();
        this.goMiningProcedures = [];
        this.hasFeatureTypes = false;
        system.run(()=>{
            if (!this.entity.isValid) return;
            const bigBrain = this.entity.getMobComponent?.("BigBrainComponent");
            this.goMiningProcedures = bigBrain?.findAll?.(GoMiningProcedure) ?? [];
        });
    }
}
FeatureReacherEmitterComponent.EntityTypes = [
    "minecraft:player"
];
export { FeatureReacherEmitterComponent as default };
