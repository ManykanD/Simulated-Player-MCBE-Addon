import FeatureCacheData from "../../data/FeatureCacheData.js";
import FeatureCache from "../FeatureCache.js";
import V3 from "../../helpers/vectors/V3.js";
import BlockUtils from "../../utils/BlockUtils.js";
import AbstractMobComponent from "../../mob-components/AbstractMobComponent.js";
import { EntityStore } from "../../store/EntityStore.js";

class FeatureReacherComponent extends AbstractMobComponent {
    onReach(event) {
        if (!this.entity.isValid) return;
        if (event.entity.id !== this.entityId) return;

        const location = V3.fromEntity(this.entity, true);
        const featureType = this.entity.getProperty?.("spui:feature");
        const blockFilter = {
            includeTypes: FeatureCache.getFeatureType(featureType).searchBlockTypes
        };
        const radius = FeatureCacheData.FeatureReacherBlockSearchRadius;
        const blockVolume = BlockUtils.getBlocksInVolume(location, radius, blockFilter);
        const feature = this.getFeatureInListBlockVolume(blockVolume, location.dimension);
        if (!feature) return;

        const emitter = EntityStore.getOwner(this.entity);
        if (!emitter?.isValid) return;

        const emitterComponent = emitter.getMobComponent?.("FeatureReacherEmitterComponent");
        if (!emitterComponent) return;

        emitterComponent.addReachableFeature(featureType, feature);
    }

    getFeatureInListBlockVolume(volume, dimension) {
        for (const block of volume.getBlockLocationIterator()) {
            const vector = new V3(block).setDimension(dimension);
            const feature = FeatureCache.getFeatureAtLocation(vector);
            if (feature) return feature;
        }

        for (const block of volume.getBlockLocationIterator()) {
            const vector = new V3(block).setDimension(dimension);
            const feature = FeatureCache.getLazyFeatureAtLocation(vector);
            if (feature) return feature;
        }

        return null;
    }

    constructor(entity) {
        super(entity);
        // Avoid creating a separate native subscription for every reacher.
        this.onWorldEvent("WorldAfterEvents", "dataDrivenEntityTrigger", this.onReach.bind(this), {
            entityTypes: FeatureReacherComponent.EntityTypes,
            eventTypes: ["spui:on_reach"]
        });
    }
}

FeatureReacherComponent.EntityTypes = ["spui:feature_reacher"];

export { FeatureReacherComponent as default };
