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
    "simulated:aip"
];
export { FeatureReacherEmitterComponent as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkZlYXR1cmVSZWFjaGVyRW1pdHRlckNvbXBvbmVudC50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBFbnRpdHksIFNwYXduRW50aXR5T3B0aW9ucywgc3lzdGVtIH0gZnJvbSBcIkBtaW5lY3JhZnQvc2VydmVyXCI7XHJcbmltcG9ydCB7IEdvTWluaW5nUHJvY2VkdXJlIH0gZnJvbSBcIkJpZ0JyYWluL1Byb2NlZHVyZXMvR29NaW5pbmdQcm9jZWR1cmVcIjtcclxuaW1wb3J0IEZlYXR1cmVDYWNoZURhdGEgZnJvbSBcIkRhdGEvRmVhdHVyZUNhY2hlRGF0YVwiO1xyXG5pbXBvcnQgeyBGZWF0dXJlLCBGZWF0dXJlSWRlbnRpZmllciB9IGZyb20gXCJGZWF0dXJlQ2FjaGUvVHlwZXNcIjtcclxuaW1wb3J0IFYzIGZyb20gXCJIZWxwZXJzL1ZlY3RvcnMvVjNcIjtcclxuaW1wb3J0IEFic3RyYWN0TW9iQ29tcG9uZW50IGZyb20gXCIuLi8uLi9Nb2JDb21wb25lbnRzL0Fic3RyYWN0TW9iQ29tcG9uZW50XCI7XHJcblxyXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBGZWF0dXJlUmVhY2hlckVtaXR0ZXJDb21wb25lbnQgZXh0ZW5kcyBBYnN0cmFjdE1vYkNvbXBvbmVudCB7XHJcbiAgICBwdWJsaWMgc3RhdGljIEVudGl0eVR5cGVzOiBzdHJpbmdbXSA9IFtcImdtMV9za3k6YWlwXCJdO1xyXG5cclxuICAgIHByaXZhdGUgcmVhZG9ubHkgYWxsRmVhdHVyZVJlYWNoZXJUeXBlczogRmVhdHVyZUlkZW50aWZpZXJbXSA9IFtcclxuICAgICAgICBcImNvYWxcIixcclxuICAgICAgICBcImNvcHBlclwiLFxyXG4gICAgICAgIFwiaXJvblwiLFxyXG4gICAgICAgIFwiZGlhbW9uZFwiLFxyXG4gICAgICAgIFwicmVkc3RvbmVcIixcclxuICAgICAgICBcImxhcGlzXCIsXHJcbiAgICAgICAgXCJlbWVyYWxkXCIsXHJcbiAgICAgICAgXCJzdG9uZVwiLFxyXG4gICAgXTtcclxuICAgIHByaXZhdGUgcmVhZG9ubHkgcmVhY2hhYmxlRmVhdHVyZXMgPSBuZXcgTWFwPEZlYXR1cmVJZGVudGlmaWVyLCBNYXA8c3RyaW5nLCB7IGZlYXR1cmU6IEZlYXR1cmU7IGxhc3RVcGRhdGU6IG51bWJlciB9Pj4oKTtcclxuXHJcbiAgICBwcml2YXRlIGdvTWluaW5nUHJvY2VkdXJlczogR29NaW5pbmdQcm9jZWR1cmVbXSA9IFtdO1xyXG5cclxuICAgIHByaXZhdGUgaGFzRmVhdHVyZVR5cGVzID0gZmFsc2U7XHJcblxyXG4gICAgcHVibGljIGNvbnN0cnVjdG9yKGVudGl0eTogRW50aXR5KSB7XHJcbiAgICAgICAgc3VwZXIoZW50aXR5LCAxKTtcclxuXHJcbiAgICAgICAgc3lzdGVtLnJ1bigoKSA9PiB7XHJcbiAgICAgICAgICAgIGlmICghdGhpcy5lbnRpdHkuaXNWYWxpZCkgcmV0dXJuO1xyXG4gICAgICAgICAgICBjb25zdCBiaWdCcmFpbiA9IHRoaXMuZW50aXR5LmdldE1vYkNvbXBvbmVudChcIkJpZ0JyYWluQ29tcG9uZW50XCIpITtcclxuICAgICAgICAgICAgdGhpcy5nb01pbmluZ1Byb2NlZHVyZXMgPSBiaWdCcmFpbi5maW5kQWxsKEdvTWluaW5nUHJvY2VkdXJlKTtcclxuICAgICAgICB9KTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIGdldEN1cnJlbnRGZWF0dXJlVHlwZXMoKTogRmVhdHVyZUlkZW50aWZpZXJbXSB7XHJcbiAgICAgICAgZm9yIChjb25zdCBzdGF0ZSBvZiB0aGlzLmdvTWluaW5nUHJvY2VkdXJlcykge1xyXG4gICAgICAgICAgICBpZiAoIXN0YXRlLmlzQWN0aXZlKSBjb250aW51ZTtcclxuICAgICAgICAgICAgcmV0dXJuIHN0YXRlLmdldEN1cnJlbnRGZWF0dXJlVHlwZXMoKTtcclxuICAgICAgICB9XHJcbiAgICAgICAgcmV0dXJuIFtdO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBwcm9jZXNzKCk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMucHVyZ2VFeHBpcmVkRmVhdHVyZXMoKTtcclxuXHJcbiAgICAgICAgY29uc3QgZmVhdHVyZVR5cGVzID0gdGhpcy5nZXRDdXJyZW50RmVhdHVyZVR5cGVzKCk7XHJcbiAgICAgICAgY29uc3QgaGFzRmVhdHVyZVR5cGVzID0gZmVhdHVyZVR5cGVzLmxlbmd0aCA+IDA7XHJcbiAgICAgICAgY29uc3QgZGlkR2FpbkZlYXR1cmVUeXBlcyA9ICF0aGlzLmhhc0ZlYXR1cmVUeXBlcyAmJiBoYXNGZWF0dXJlVHlwZXM7XHJcbiAgICAgICAgdGhpcy5oYXNGZWF0dXJlVHlwZXMgPSBoYXNGZWF0dXJlVHlwZXM7XHJcblxyXG4gICAgICAgIGlmICghdGhpcy5oYXNGZWF0dXJlVHlwZXMpIHJldHVybjtcclxuICAgICAgICBpZiAoZGlkR2FpbkZlYXR1cmVUeXBlcykgcmV0dXJuIHRoaXMuZW1pdFJlYWNoZXJzKGZlYXR1cmVUeXBlcyk7XHJcbiAgICAgICAgaWYgKE1haW4uY3VycmVudFRpY2sgJSBGZWF0dXJlQ2FjaGVEYXRhLkZlYXR1cmVSZWFjaGVyRW1pdHRlckludGVydmFsID09PSAwKSB0aGlzLmVtaXRSZWFjaGVycyhmZWF0dXJlVHlwZXMpO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgcHVyZ2VFeHBpcmVkRmVhdHVyZXMoKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3QgZXhwaXJhdGlvblRpbWUgPSBNYWluLmN1cnJlbnRUaWNrIC0gRmVhdHVyZUNhY2hlRGF0YS5SZWFjaGFibGVGZWF0dXJlRXhwaXJhdGlvbjtcclxuICAgICAgICBmb3IgKGNvbnN0IFtmZWF0dXJlVHlwZSwgZW50cmllc10gb2YgdGhpcy5yZWFjaGFibGVGZWF0dXJlcykge1xyXG4gICAgICAgICAgICBmb3IgKGNvbnN0IFtpZCwgeyBmZWF0dXJlLCBsYXN0VXBkYXRlIH1dIG9mIGVudHJpZXMpIHtcclxuICAgICAgICAgICAgICAgIGlmIChmZWF0dXJlLmlzUmVtb3ZlZCB8fCBsYXN0VXBkYXRlIDwgZXhwaXJhdGlvblRpbWUpIGVudHJpZXMuZGVsZXRlKGlkKTtcclxuICAgICAgICAgICAgfVxyXG4gICAgICAgICAgICBpZiAoZW50cmllcy5zaXplID09PSAwKSB0aGlzLnJlYWNoYWJsZUZlYXR1cmVzLmRlbGV0ZShmZWF0dXJlVHlwZSk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBmb3JjZUVtaXRBbGxSZWFjaGVycygpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLmVtaXRSZWFjaGVycyh0aGlzLmFsbEZlYXR1cmVSZWFjaGVyVHlwZXMpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBlbWl0UmVhY2hlcnMoZmVhdHVyZVR5cGVzOiBGZWF0dXJlSWRlbnRpZmllcltdKTogdm9pZCB7XHJcbiAgICAgICAgaWYgKCF0aGlzLmVudGl0eS5pc1ZhbGlkKSByZXR1cm47XHJcblxyXG4gICAgICAgIGNvbnN0IGxvY2F0aW9uID0gVjMuZnJvbUVudGl0eSh0aGlzLmVudGl0eSwgb3ZlcndvcmxkKTtcclxuICAgICAgICBjb25zdCBkaW1lbnNpb24gPSBsb2NhdGlvbi5kaW1lbnNpb24hO1xyXG4gICAgICAgIGNvbnN0IHJvdGF0aW9uID0gdGhpcy5lbnRpdHkuZ2V0Um90YXRpb24oKTtcclxuICAgICAgICBjb25zdCBmb3J3YXJkVmVjdG9yID0gVjMuZnJvbVlhd1BpdGNoKHJvdGF0aW9uLnksIHJvdGF0aW9uLngpO1xyXG5cclxuICAgICAgICAvLyBTcGF3biBub2RlcyBpbiBmcm9udCBvZiB0aGUgZW50aXR5XHJcbiAgICAgICAgY29uc3Qgc3Bhd25Mb2NhdGlvbiA9IGxvY2F0aW9uLmFkZChmb3J3YXJkVmVjdG9yLm11bHRpcGx5KDEpKTtcclxuXHJcbiAgICAgICAgaWYgKCFzcGF3bkxvY2F0aW9uLmlzTG9hZGVkKCkpIHJldHVybjtcclxuXHJcbiAgICAgICAgZm9yIChjb25zdCBmZWF0dXJlVHlwZSBvZiBmZWF0dXJlVHlwZXMpIHtcclxuICAgICAgICAgICAgY29uc3Qgc3Bhd25PcHRpb25zOiBTcGF3bkVudGl0eU9wdGlvbnMgPSB7IHNwYXduRXZlbnQ6IGBnbTFfc2t5OmZlYXR1cmUuJHtmZWF0dXJlVHlwZX1gIH07XHJcblxyXG4gICAgICAgICAgICBjb25zdCBlbnRpdHkgPSBkaW1lbnNpb24uc3Bhd25FbnRpdHkoXCJnbTFfc2t5OmZlYXR1cmVfcmVhY2hlclwiLCBzcGF3bkxvY2F0aW9uLCBzcGF3bk9wdGlvbnMpO1xyXG5cclxuICAgICAgICAgICAgRW50aXR5U3RvcmUuc2V0T3duZXIoZW50aXR5LCB0aGlzLmVudGl0eSk7XHJcbiAgICAgICAgfVxyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBhZGRSZWFjaGFibGVGZWF0dXJlKGZlYXR1cmVUeXBlOiBGZWF0dXJlSWRlbnRpZmllciwgZmVhdHVyZTogRmVhdHVyZSk6IHZvaWQge1xyXG4gICAgICAgIGxldCBlbnRyaWVzID0gdGhpcy5yZWFjaGFibGVGZWF0dXJlcy5nZXQoZmVhdHVyZVR5cGUpO1xyXG4gICAgICAgIGlmICghZW50cmllcykge1xyXG4gICAgICAgICAgICBlbnRyaWVzID0gbmV3IE1hcCgpO1xyXG4gICAgICAgICAgICB0aGlzLnJlYWNoYWJsZUZlYXR1cmVzLnNldChmZWF0dXJlVHlwZSwgZW50cmllcyk7XHJcbiAgICAgICAgfVxyXG4gICAgICAgIGVudHJpZXMuc2V0KGZlYXR1cmUuaWQsIHsgZmVhdHVyZSwgbGFzdFVwZGF0ZTogTWFpbi5jdXJyZW50VGljayB9KTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgZ2V0UmVhY2hhYmxlRmVhdHVyZXMoZmVhdHVyZVR5cGU6IEZlYXR1cmVJZGVudGlmaWVyKTogRmVhdHVyZVtdIHtcclxuICAgICAgICBjb25zdCBlbnRyaWVzID0gdGhpcy5yZWFjaGFibGVGZWF0dXJlcy5nZXQoZmVhdHVyZVR5cGUpO1xyXG4gICAgICAgIGlmICghZW50cmllcykgcmV0dXJuIFtdO1xyXG5cclxuICAgICAgICBjb25zdCBmZWF0dXJlczogRmVhdHVyZVtdID0gW107XHJcbiAgICAgICAgZm9yIChjb25zdCB7IGZlYXR1cmUgfSBvZiBlbnRyaWVzLnZhbHVlcygpKSB7XHJcbiAgICAgICAgICAgIGlmICghZmVhdHVyZS5pc1JlbW92ZWQpIGZlYXR1cmVzLnB1c2goZmVhdHVyZSk7XHJcbiAgICAgICAgfVxyXG4gICAgICAgIHJldHVybiBmZWF0dXJlcztcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsic3lzdGVtIiwiR29NaW5pbmdQcm9jZWR1cmUiLCJGZWF0dXJlQ2FjaGVEYXRhIiwiVjMiLCJBYnN0cmFjdE1vYkNvbXBvbmVudCIsIkZlYXR1cmVSZWFjaGVyRW1pdHRlckNvbXBvbmVudCIsImdldEN1cnJlbnRGZWF0dXJlVHlwZXMiLCJzdGF0ZSIsImdvTWluaW5nUHJvY2VkdXJlcyIsImlzQWN0aXZlIiwicHJvY2VzcyIsInB1cmdlRXhwaXJlZEZlYXR1cmVzIiwiZmVhdHVyZVR5cGVzIiwiaGFzRmVhdHVyZVR5cGVzIiwibGVuZ3RoIiwiZGlkR2FpbkZlYXR1cmVUeXBlcyIsImVtaXRSZWFjaGVycyIsIk1haW4iLCJjdXJyZW50VGljayIsIkZlYXR1cmVSZWFjaGVyRW1pdHRlckludGVydmFsIiwiZXhwaXJhdGlvblRpbWUiLCJSZWFjaGFibGVGZWF0dXJlRXhwaXJhdGlvbiIsImZlYXR1cmVUeXBlIiwiZW50cmllcyIsInJlYWNoYWJsZUZlYXR1cmVzIiwiaWQiLCJmZWF0dXJlIiwibGFzdFVwZGF0ZSIsImlzUmVtb3ZlZCIsImRlbGV0ZSIsInNpemUiLCJmb3JjZUVtaXRBbGxSZWFjaGVycyIsImFsbEZlYXR1cmVSZWFjaGVyVHlwZXMiLCJlbnRpdHkiLCJpc1ZhbGlkIiwibG9jYXRpb24iLCJmcm9tRW50aXR5Iiwib3ZlcndvcmxkIiwiZGltZW5zaW9uIiwicm90YXRpb24iLCJnZXRSb3RhdGlvbiIsImZvcndhcmRWZWN0b3IiLCJmcm9tWWF3UGl0Y2giLCJ5IiwieCIsInNwYXduTG9jYXRpb24iLCJhZGQiLCJtdWx0aXBseSIsImlzTG9hZGVkIiwic3Bhd25PcHRpb25zIiwic3Bhd25FdmVudCIsInNwYXduRW50aXR5IiwiRW50aXR5U3RvcmUiLCJzZXRPd25lciIsImFkZFJlYWNoYWJsZUZlYXR1cmUiLCJnZXQiLCJNYXAiLCJzZXQiLCJnZXRSZWFjaGFibGVGZWF0dXJlcyIsImZlYXR1cmVzIiwidmFsdWVzIiwicHVzaCIsInJ1biIsImJpZ0JyYWluIiwiZ2V0TW9iQ29tcG9uZW50IiwiZmluZEFsbCIsIkVudGl0eVR5cGVzIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFxQ0EsTUFBTSxRQUFRLG9CQUFvQjtBQUN2RSxTQUFTQyxpQkFBaUIsUUFBUSx3Q0FBd0M7QUFDMUUsT0FBT0Msc0JBQXNCLHdCQUF3QjtBQUVyRCxPQUFPQyxRQUFRLHFCQUFxQjtBQUNwQyxPQUFPQywwQkFBMEIsMkNBQTJDO0FBRTdELE1BQU1DLHVDQUF1Q0Q7SUE2QmhERSx5QkFBOEM7UUFDbEQsS0FBSyxNQUFNQyxTQUFTLElBQUksQ0FBQ0Msa0JBQWtCLENBQUU7WUFDekMsSUFBSSxDQUFDRCxNQUFNRSxRQUFRLEVBQUU7WUFDckIsT0FBT0YsTUFBTUQsc0JBQXNCO1FBQ3ZDO1FBQ0EsT0FBTyxFQUFFO0lBQ2I7SUFFT0ksVUFBZ0I7UUFDbkIsSUFBSSxDQUFDQyxvQkFBb0I7UUFFekIsTUFBTUMsZUFBZSxJQUFJLENBQUNOLHNCQUFzQjtRQUNoRCxNQUFNTyxrQkFBa0JELGFBQWFFLE1BQU0sR0FBRztRQUM5QyxNQUFNQyxzQkFBc0IsQ0FBQyxJQUFJLENBQUNGLGVBQWUsSUFBSUE7UUFDckQsSUFBSSxDQUFDQSxlQUFlLEdBQUdBO1FBRXZCLElBQUksQ0FBQyxJQUFJLENBQUNBLGVBQWUsRUFBRTtRQUMzQixJQUFJRSxxQkFBcUIsT0FBTyxJQUFJLENBQUNDLFlBQVksQ0FBQ0o7UUFDbEQsSUFBSUssS0FBS0MsV0FBVyxHQUFHaEIsaUJBQWlCaUIsNkJBQTZCLEtBQUssR0FBRyxJQUFJLENBQUNILFlBQVksQ0FBQ0o7SUFDbkc7SUFFUUQsdUJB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