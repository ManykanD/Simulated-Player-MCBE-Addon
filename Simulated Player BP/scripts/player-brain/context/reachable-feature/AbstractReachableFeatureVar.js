import FeatureCache from "../../../feature-cache/FeatureCache.js";
import HomeHelper from "../../../homes/HomeHelper.js";
import V3 from "../../../helpers/vectors/V3.js";
import PlayerBrainContextData from "../../../data/player-brain/PlayerBrainContextData.js";
import EntityContextVar from "../../../state-skeleton/EntityContextVar.js";
/**
 * Abstract base class for context variables that track reachable features of a given type.
 * Updated by `FeatureReacherComponent` when a `simulated:feature_reacher` entity reaches a feature.
 */ export class AbstractReachableFeatureVar extends EntityContextVar {
    computeValue() {
        const emitterComponent = this.entity.getMobComponent?.("FeatureReacherEmitterComponent")
            ?? this.context?.brain?.featureReacherEmitter;
        let features = [];
        if (emitterComponent) {
            try {
                features = emitterComponent.getReachableFeatures?.(this.featureTypeId) ?? [];
            } catch {
                features = [];
            }
        }
        // If the local emitter has not reported a feature yet, fall back to the
        // nearest feature discovered by the shared subchunk scanner. Mining still
        // re-checks reachability before it starts breaking blocks.
        if (features.length === 0) {
            const featureType = FeatureCache.getFeatureType(this.featureTypeId);
            const origin = V3.fromEntity(this.entity, overworld);
            const key = this.featureTypeId.charAt(0).toUpperCase() + this.featureTypeId.slice(1);
            const cylinder = this.searchCylinder ?? PlayerBrainContextData[key] ?? { radius: 32, yOffsetRange: [-32, 4] };
            const nearest = featureType.getNearestUnlockedFeatureInCylinder(origin, cylinder);
            if (nearest) features = [nearest];
        }
        features = features.filter((feature)=>!HomeHelper.isFeatureInNearestHome(feature));
        features = features.filter((feature)=>!FeatureCache.isFeatureLockedByOther(feature, this.entity.id));
        if (features.length === 0) return null;
        return {
            features
        };
    }
    constructor(...args){
        super(...args);
        this.invalidationDuration = 1;
        /** Where to look for a feature when no reacher has reported one. */
        this.searchCylinder = null;
        this.isLazy = true;
    }
}

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkFic3RyYWN0UmVhY2hhYmxlRmVhdHVyZVZhci50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgRmVhdHVyZUNhY2hlIGZyb20gXCJGZWF0dXJlQ2FjaGUvRmVhdHVyZUNhY2hlXCI7XHJcbmltcG9ydCB7IEZlYXR1cmUsIEZlYXR1cmVUeXBlSWQgfSBmcm9tIFwiRmVhdHVyZUNhY2hlL1R5cGVzXCI7XHJcbmltcG9ydCBIb21lSGVscGVyIGZyb20gXCJIb21lcy9Ib21lSGVscGVyXCI7XHJcblxyXG5pbXBvcnQgRW50aXR5Q29udGV4dFZhciBmcm9tIFwiU3RhdGVTa2VsZXRvbi9FbnRpdHlDb250ZXh0VmFyXCI7XHJcblxyXG5leHBvcnQgaW50ZXJmYWNlIFJlYWNoYWJsZUZlYXR1cmVDb250ZXh0IHtcclxuICAgIGZlYXR1cmVzOiBGZWF0dXJlW107XHJcbn1cclxuXHJcbi8qKlxyXG4gKiBBYnN0cmFjdCBiYXNlIGNsYXNzIGZvciBjb250ZXh0IHZhcmlhYmxlcyB0aGF0IHRyYWNrIHJlYWNoYWJsZSBmZWF0dXJlcyBvZiBhIGdpdmVuIHR5cGUuXHJcbiAqIFVwZGF0ZWQgYnkgYEZlYXR1cmVSZWFjaGVyQ29tcG9uZW50YCB3aGVuIGEgYGdtMV9za3k6ZmVhdHVyZV9yZWFjaGVyYCBlbnRpdHkgcmVhY2hlcyBhIGZlYXR1cmUuXHJcbiAqL1xyXG5leHBvcnQgYWJzdHJhY3QgY2xhc3MgQWJzdHJhY3RSZWFjaGFibGVGZWF0dXJlVmFyIGV4dGVuZHMgRW50aXR5Q29udGV4dFZhcjxSZWFjaGFibGVGZWF0dXJlQ29udGV4dCB8IG51bGw+IHtcclxuICAgIHByb3RlY3RlZCByZWFkb25seSBpbnZhbGlkYXRpb25EdXJhdGlvbiA9IDE7XHJcbiAgICBwcm90ZWN0ZWQgcmVhZG9ubHkgaXNMYXp5ID0gdHJ1ZTtcclxuXHJcbiAgICAvKiogVGhlIGlkZW50aWZpZXIgb2YgdGhlIGZlYXR1cmUgdHlwZSB0byBsb29rIHVwICovXHJcbiAgICBwcm90ZWN0ZWQgYWJzdHJhY3QgcmVhZG9ubHkgZmVhdHVyZVR5cGVJZDogRmVhdHVyZVR5cGVJZDtcclxuXHJcbiAgICBwcm90ZWN0ZWQgY29tcHV0ZVZhbHVlKCk6IFJlYWNoYWJsZUZlYXR1cmVDb250ZXh0IHwgbnVsbCB7XHJcbiAgICAgICAgY29uc3QgZW1pdHRlckNvbXBvbmVudCA9IHRoaXMuZW50aXR5LmdldE1vYkNvbXBvbmVudChcIkZlYXR1cmVSZWFjaGVyRW1pdHRlckNvbXBvbmVudFwiKTtcclxuICAgICAgICBpZiAoIWVtaXR0ZXJDb21wb25lbnQpIHJldHVybiBudWxsO1xyXG5cclxuICAgICAgICBsZXQgZmVhdHVyZXMgPSBlbWl0dGVyQ29tcG9uZW50LmdldFJlYWNoYWJsZUZlYXR1cmVzKHRoaXMuZmVhdHVyZVR5cGVJZCk7XHJcbiAgICAgICAgZmVhdHVyZXMgPSBmZWF0dXJlcy5maWx0ZXIoKGZlYXR1cmUpID0+ICFIb21lSGVscGVyLmlzRmVhdHVyZUluTmVhcmVzdEhvbWUoZmVhdHVyZSkpO1xyXG4gICAgICAgIGZlYXR1cmVzID0gZmVhdHVyZXMuZmlsdGVyKChmZWF0dXJlKSA9PiAhRmVhdHVyZUNhY2hlLmlzRmVhdHVyZUxvY2tlZEJ5T3RoZXIoZmVhdHVyZSwgdGhpcy5lbnRpdHkuaWQpKTtcclxuICAgICAgICBpZiAoZmVhdHVyZXMubGVuZ3RoID09PSAwKSByZXR1cm4gbnVsbDtcclxuXHJcbiAgICAgICAgcmV0dXJuIHsgZmVhdHVyZXMgfTtcclxuICAgIH1cclxufVxyXG4iXSwibmFtZXMiOlsiRmVhdHVyZUNhY2hlIiwiSG9tZUhlbHBlciIsIkVudGl0eUNvbnRleHRWYXIiLCJBYnN0cmFjdFJlYWNoYWJsZUZlYXR1cmVWYXIiLCJjb21wdXRlVmFsdWUiLCJlbWl0dGVyQ29tcG9uZW50IiwiZW50aXR5IiwiZ2V0TW9iQ29tcG9uZW50IiwiZmVhdHVyZXMiLCJnZXRSZWFjaGFibGVGZWF0dXJlcyIsImZlYXR1cmVUeXBlSWQiLCJmaWx0ZXIiLCJmZWF0dXJlIiwiaXNGZWF0dXJlSW5OZWFyZXN0SG9tZSIsImlzRmVhdHVyZUxvY2tlZEJ5T3RoZXIiLCJpZCIsImxlbmd0aCIsImludmFsaWRhdGlvbkR1cmF0aW9uIiwiaXNMYXp5Il0sIm1hcHBpbmdzIjoiQUFBQSxPQUFPQSxrQkFBa0IsNEJBQTRCO0FBRXJELE9BQU9DLGdCQUFnQixtQkFBbUI7QUFFMUMsT0FBT0Msc0JBQXNCLGlDQUFpQztBQU05RDs7O0NBR0MsR0FDRCxPQUFPLE1BQWVDLG9DQUFvQ0Q7SUFPNUNFLGVBQStDO1FBQ3JELE1BQU1DLG1CQUFtQixJQUFJLENBQUNDLE1BQU0sQ0FBQ0MsZUFBZSxDQUFDO1FBQ3JELElBQUksQ0FBQ0Ysa0JBQWtCLE9BQU87UUFFOUIsSUFBSUcsV0FBV0gsaUJBQWlCSSxvQkFBb0IsQ0FBQyxJQUFJLENBQUNDLGFBQWE7UUFDdkVGLFdBQVdBLFNBQVNHLE1BQU0sQ0FBQyxDQUFDQyxVQUFZLENBQUNYLFdBQVdZLHNCQUFzQixDQUFDRDtRQUMzRUosV0FBV0EsU0FBU0csTUFBTSxDQUFDLENBQUNDLFVBQVksQ0FBQ1osYUFBYWMsc0JBQXNCLENBQUNGLFNBQVMsSUFBSSxDQUFDTixNQUFNLENBQUNTLEVBQUU7UUFDcEcsSUFBSVAsU0FBU1EsTUFBTSxLQUFLLEdBQUcsT0FBTztRQUVsQyxPQUFPO1lBQUVSO1FBQVM7SUFDdEI7OzthQWhCbUJTLHVCQUF1QjthQUN2QkMsU0FBUzs7QUFnQmhDIn0=
