import { world } from "@minecraft/server";
import { system, TicksPerSecond } from "@minecraft/server";
import FeatureCacheData from "../data/FeatureCacheData.js";
import FeatureTypeRegistry from "./FeatureTypeRegistry.js";
import V3 from "../helpers/vectors/V3.js";
import Volume from "../helpers/vectors/Volume.js";
import { createCachedProxy } from "../helpers/CachedProxy.js";
import { EventSubscriber } from "../utils/EventSubscriber.js";
import { PlayersCache } from "../utils/PlayersCache.js";
class FeatureCache {
    /** Initialises the cache once; safe to call from anywhere, any number of times. */
    static ensureInit() {
        if (this.initialised) return true;
        try {
            this.init();
            return true;
        } catch (error) {
            console.warn(`[FeatureCache] could not start: ${error}`);
            return false;
        }
    }
    static init() {
        if (this.initialised) return;
        this.initialised = true;
        for (const featureTypeClass of FeatureTypeRegistry){
            const instance = new featureTypeClass();
            this.featureTypes.set(instance.identifier, instance);
            const types = instance.isLazy ? this.lazyFeatureBlockTypes : this.featureBlockTypes;
            for (const blockType of instance.searchBlockTypes)types.add(blockType);
        }
        try {
        EventSubscriber.subscribe("WorldAfterEvents", "playerPlaceBlock", (e)=>{
            this.onBlockChanged(V3.fromBlock(e.block, true), e.block.permutation);
        });
        EventSubscriber.subscribe("WorldAfterEvents", "playerBreakBlock", (e)=>{
            this.onBlockChanged(V3.fromBlock(e.block, true), e.brokenBlockPermutation);
        });
        } catch (error) {
            console.warn(`[FeatureCache] block updates are off: ${error}`);
        }
    }
    static getFeatureType(featureType) {
        const type = this.featureTypes.get(featureType);
        if (!type) throw new Error(`Unknown feature type: ${featureType}`);
        return type;
    }
    static isFeatureLockedByOther(feature, entityId) {
        return feature.lockedBy !== null && feature.lockedBy !== entityId;
    }
    /** Checks if a feature is not removed and is in a loaded chunk */ static isFeatureValid(feature) {
        if (feature.isRemoved) return false;
        for (const block of feature.blocks){
            if (!block.isLoaded()) return false;
        }
        return true;
    }
    // #region Scan Queue
    static *scanSubchunk(key) {
        const filter = {
            includeTypes: [
                ...this.featureBlockTypes
            ]
        };
        const listBlockVolume = this.getBlocksInSubchunk(key, filter);
        if (!listBlockVolume) return;
        for (const location of listBlockVolume.getBlockLocationIterator()){
            const vector = new V3(location).setDimension('overworld');
            if (!vector) continue;
            this.tryProcessBlockAt(vector);
            yield;
        }
        this.scannedSubchunks.add(key);
    }
    static queueSubchunkScan(subchunk) {
        const key = subchunk.toString();
        if (this.scannedSubchunks.has(key)) return;
        if (this.scanQueue.has(key)) return;
        this.scanQueue.add(key);
        this.ensureScanJob();
    }
    static ensureScanJob() {
        if (this.scanJobId !== null) return;
        this.scanJobId = system.runJob(this.processScanQueue());
    }
    static *processScanQueue() {
        while(this.scanQueue.size > 0){
            const next = this.scanQueue.values().next().value;
            this.scanQueue.delete(next);
            if (this.scannedSubchunks.has(next)) continue;
            yield* this.scanSubchunk(next);
            yield;
        }
        this.scanJobId = null;
    }
    // #endregion
    // #region Invalidation
    static invalidateSubchunk(subchunk) {
        const key = subchunk.toString();
        for (const featureType of this.featureTypes.values()){
            featureType.clearProcessed(key);
            featureType.clearFeatures(key);
        }
        this.scannedSubchunks.delete(key);
    }
    static onBlockChanged(location, permutation) {
        // Don't invalidate cache if irrelevant block type
        const typeId = permutation.type.id;
        if (!this.featureBlockTypes.has(typeId) && !this.lazyFeatureBlockTypes.has(typeId)) return;
        if (location.dimension?.id !== world.getDimension('overworld').id) return;
        const subchunk = this.blockToSubchunk(location);
        this.invalidateSubchunk(subchunk);
        this.queueSubchunkScan(subchunk);
    }
    static isSubchunkInvalid(subchunkKey) {
        return !this.scannedSubchunks.has(subchunkKey);
    }
    static tryProcessBlockAt(location, force = false) {
        const block = location.dimension.getBlock(location);
        if (!block) return null;
        const cachedBlock = createCachedProxy(block);
        for (const featureType of this.featureTypes.values()){
            if (featureType.isLazy) continue;
            const feature = featureType.tryProcessBlock(cachedBlock, force);
            if (!feature) continue;
            featureType.addFeature(feature);
            return feature;
        }
        return null;
    }
    static getFeatureAtLocation(location) {
        const locationKey = location.toString();
        for (const featureType of this.featureTypes.values()){
            const feature = featureType.getFeatureAtLocation(locationKey);
            if (feature) return feature;
        }
        return null;
    }
    static getLazyFeatureAtLocation(location) {
        const dimension = location.dimension ?? world.getDimension('overworld');
        const block = dimension.getBlock(location);
        if (!block) return null;
        const cachedBlock = createCachedProxy(block);
        for (const featureType of this.featureTypes.values()){
            if (!featureType.isLazy) continue;
            if (!featureType.searchBlockTypes.includes(cachedBlock.typeId)) continue;
            const feature = featureType.tryProcessBlock(cachedBlock);
            if (!feature) continue;
            this.addLazyFeature(featureType, feature);
            return feature;
        }
        return null;
    }
    static addLazyFeature(type, feature) {
        type.addFeature(feature);
        const subchunk = FeatureCache.blockToSubchunk(feature.root);
        this.lazyScannedSubchunks.add(subchunk.toString());
    }
    static removeFeature(feature) {
        const featureType = this.featureTypes.get(feature.type);
        featureType?.removeFeature(feature);
        feature.isRemoved = true;
    }
    static getFeatureById(id) {
        for (const featureType of this.featureTypes.values()){
            const feature = featureType.getFeatureById(id);
            if (feature) return feature;
        }
        return null;
    }
    // #endregion
    // #region Persistence
    static purgeUnloadedSubchunks() {
        if (this.purgeJobId !== null) return;
        const now = system.currentTick;
        if (now < this.nextPurgeTick) return;
        this.nextPurgeTick = now + FeatureCache.PURGE_INTERVAL;
        this.purgeJobId = system.runJob(this.runPurge());
    }
    static *runPurge() {
        const purgeRadius = FeatureCacheData.PurgeRadius;
        const playerSubchunks = PlayersCache.getAllPlayerEntities().map((p)=>this.blockToSubchunk(V3.fromEntity(p, true)));
        const keys = [
            ...this.scannedSubchunks.keys(),
            ...this.lazyScannedSubchunks.keys()
        ];
        for (const key of keys){
            const subchunk = V3.fromString(key);
            const isNearAnyPlayer = playerSubchunks.some((sc)=>{
                const dx = Math.abs(subchunk.x - sc.x);
                const dz = Math.abs(subchunk.z - sc.z);
                return dx <= purgeRadius && dz <= purgeRadius;
            });
            if (!isNearAnyPlayer) this.invalidateSubchunk(subchunk);
            yield;
        }
        this.purgeJobId = null;
    }
    // #endregion
    // #region Utilities
    static getBlocksInSubchunk(subchunkKey, filter) {
        const subchunkCorner = this.subchunkToBlock(V3.fromString(subchunkKey));
        if (!subchunkCorner) return null;
        const dimension = subchunkCorner.dimension ?? world.getDimension('overworld');
        if (!subchunkCorner.isLoaded()) return null;
        const size = new V3(FeatureCacheData.SubchunkSize - 1);
        const volume = Volume.fromSize(size, false).offset(subchunkCorner);
        const blockVolume = volume.toBlockVolume();
        return dimension.getBlocks(blockVolume, filter, true);
    }
    static blockToSubchunk(location) {
        const size = FeatureCacheData.SubchunkSize;
        return location.$.divide(size).floor();
    }
    static subchunkToBlock(location) {
        const size = FeatureCacheData.SubchunkSize;
        return location.multiply(size);
    }
    static toJSON() {
        const json = {};
        for (const key of this.scannedSubchunks.keys()){
            const subchunkJson = {};
            for (const featureType of this.featureTypes.values()){
                const features = featureType.getFeatures(key);
                if (features.length === 0) continue;
                const featureTypeJson = {};
                for (const feature of features){
                    featureTypeJson[feature.id] = {
                        root: feature.root,
                        blocks: feature.blocks
                    };
                }
                subchunkJson[featureType.identifier] = featureTypeJson;
            }
            if (Object.keys(subchunkJson).length > 0) json[key] = subchunkJson;
        }
        return json;
    }
}
FeatureCache.scannedSubchunks = new Set();
FeatureCache.lazyScannedSubchunks = new Set();
FeatureCache.featureTypes = new Map();
FeatureCache.featureBlockTypes = new Set();
FeatureCache.lazyFeatureBlockTypes = new Set();
FeatureCache.scanQueue = new Set();
FeatureCache.scanJobId = null;
FeatureCache.purgeJobId = null;
FeatureCache.PURGE_INTERVAL = 10 * TicksPerSecond;
FeatureCache.nextPurgeTick = 0;
export { FeatureCache as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkZlYXR1cmVDYWNoZS50cyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBCbG9ja0ZpbHRlciwgQmxvY2tQZXJtdXRhdGlvbiwgTGlzdEJsb2NrVm9sdW1lLCBzeXN0ZW0gfSBmcm9tIFwiQG1pbmVjcmFmdC9zZXJ2ZXJcIjtcclxuaW1wb3J0IEZlYXR1cmVDYWNoZURhdGEgZnJvbSBcIkRhdGEvRmVhdHVyZUNhY2hlRGF0YVwiO1xyXG5pbXBvcnQgRmVhdHVyZVR5cGUgZnJvbSBcIkZlYXR1cmVDYWNoZS9GZWF0dXJlVHlwZVwiO1xyXG5pbXBvcnQgRmVhdHVyZVR5cGVSZWdpc3RyeSBmcm9tIFwiRmVhdHVyZUNhY2hlL0ZlYXR1cmVUeXBlUmVnaXN0cnlcIjtcclxuaW1wb3J0IFYzIGZyb20gXCJIZWxwZXJzL1ZlY3RvcnMvVjNcIjtcclxuaW1wb3J0IFZvbHVtZSBmcm9tIFwiSGVscGVycy9WZWN0b3JzL1ZvbHVtZVwiO1xyXG5cclxuaW1wb3J0IHsgY3JlYXRlQ2FjaGVkUHJveHkgfSBmcm9tIFwiSGVscGVycy9DYWNoZWRQcm94eVwiO1xyXG5cclxuaW1wb3J0IHsgRmVhdHVyZSwgRmVhdHVyZUNhY2hlRGVidWcsIEZlYXR1cmVJZGVudGlmaWVyIH0gZnJvbSBcIi4vVHlwZXNcIjtcclxuXHJcbmV4cG9ydCBkZWZhdWx0IGNsYXNzIEZlYXR1cmVDYWNoZSB7XHJcbiAgICBwcml2YXRlIHN0YXRpYyByZWFkb25seSBzY2FubmVkU3ViY2h1bmtzID0gbmV3IFNldDxzdHJpbmc+KCk7XHJcbiAgICBwcml2YXRlIHN0YXRpYyByZWFkb25seSBsYXp5U2Nhbm5lZFN1YmNodW5rcyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xyXG5cclxuICAgIHByaXZhdGUgc3RhdGljIHJlYWRvbmx5IGZlYXR1cmVUeXBlcyA9IG5ldyBNYXA8c3RyaW5nLCBGZWF0dXJlVHlwZT4oKTtcclxuICAgIHByaXZhdGUgc3RhdGljIHJlYWRvbmx5IGZlYXR1cmVCbG9ja1R5cGVzID0gbmV3IFNldDxzdHJpbmc+KCk7XHJcbiAgICBwcml2YXRlIHN0YXRpYyByZWFkb25seSBsYXp5RmVhdHVyZUJsb2NrVHlwZXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcclxuICAgIHByaXZhdGUgc3RhdGljIHJlYWRvbmx5IHNjYW5RdWV1ZSA9IG5ldyBTZXQ8c3RyaW5nPigpO1xyXG4gICAgcHJpdmF0ZSBzdGF0aWMgc2NhbkpvYklkOiBudW1iZXIgfCBudWxsID0gbnVsbDtcclxuICAgIHByaXZhdGUgc3RhdGljIHB1cmdlSm9iSWQ6IG51bWJlciB8IG51bGwgPSBudWxsO1xyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgaW5pdCgpOiB2b2lkIHtcclxuICAgICAgICBmb3IgKGNvbnN0IGZlYXR1cmVUeXBlQ2xhc3Mgb2YgRmVhdHVyZVR5cGVSZWdpc3RyeSkge1xyXG4gICAgICAgICAgICBjb25zdCBpbnN0YW5jZSA9IG5ldyBmZWF0dXJlVHlwZUNsYXNzKCk7XHJcbiAgICAgICAgICAgIHRoaXMuZmVhdHVyZVR5cGVzLnNldChpbnN0YW5jZS5pZGVudGlmaWVyLCBpbnN0YW5jZSk7XHJcbiAgICAgICAgICAgIGNvbnN0IHR5cGVzID0gaW5zdGFuY2UuaXNMYXp5ID8gdGhpcy5sYXp5RmVhdHVyZUJsb2NrVHlwZXMgOiB0aGlzLmZlYXR1cmVCbG9ja1R5cGVzO1xyXG4gICAgICAgICAgICBmb3IgKGNvbnN0IGJsb2NrVHlwZSBvZiBpbnN0YW5jZS5zZWFyY2hCbG9ja1R5cGVzKSB0eXBlcy5hZGQoYmxvY2tUeXBlKTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIEV2ZW50U3Vic2NyaWJlci5zdWJzY3JpYmUoXCJXb3JsZEFmdGVyRXZlbnRzXCIsIFwicGxheWVyUGxhY2VCbG9ja1wiLCAoZSkgPT4ge1xyXG4gICAgICAgICAgICB0aGlzLm9uQmxvY2tDaGFuZ2VkKFYzLmZyb21CbG9jayhlLmJsb2NrLCB0cnVlKSwgZS5ibG9jay5wZXJtdXRhdGlvbik7XHJcbiAgICAgICAgfSk7XHJcblxyXG4gICAgICAgIEV2ZW50U3Vic2NyaWJlci5zdWJzY3JpYmUoXCJXb3JsZEFmdGVyRXZlbnRzXCIsIFwicGxheWVyQnJlYWtCbG9ja1wiLCAoZSkgPT4ge1xyXG4gICAgICAgICAgICB0aGlzLm9uQmxvY2tDaGFuZ2VkKFYzLmZyb21CbG9jayhlLmJsb2NrLCB0cnVlKSwgZS5icm9rZW5CbG9ja1Blcm11dGF0aW9uKTtcclxuICAgICAgICB9KTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGdldEZlYXR1cmVUeXBlKGZlYXR1cmVUeXBlOiBGZWF0dXJlSWRlbnRpZmllcik6IEZlYXR1cmVUeXBlIHtcclxuICAgICAgICBjb25zdCB0eXBlID0gdGhpcy5mZWF0dXJlVHlwZXMuZ2V0KGZlYXR1cmVUeXBlKTtcclxuICAgICAgICBpZiAoIXR5cGUpIHRocm93IG5ldyBFcnJvcihgVW5rbm93biBmZWF0dXJlIHR5cGU6ICR7ZmVhdHVyZVR5cGV9YCk7XHJcbiAgICAgICAgcmV0dXJuIHR5cGU7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBpc0ZlYXR1cmVMb2NrZWRCeU90aGVyKGZlYXR1cmU6IEZlYXR1cmUsIGVudGl0eUlkOiBzdHJpbmcpOiBib29sZWFuIHtcclxuICAgICAgICByZXR1cm4gZmVhdHVyZS5sb2NrZWRCeSAhPT0gbnVsbCAmJiBmZWF0dXJlLmxvY2tlZEJ5ICE9PSBlbnRpdHlJZDtcclxuICAgIH1cclxuXHJcbiAgICAvKiogQ2hlY2tzIGlmIGEgZmVhdHVyZSBpcyBub3QgcmVtb3ZlZCBhbmQgaXMgaW4gYSBsb2FkZWQgY2h1bmsgKi9cclxuICAgIHB1YmxpYyBzdGF0aWMgaXNGZWF0dXJlVmFsaWQoZmVhdHVyZTogRmVhdHVyZSk6IGJvb2xlYW4ge1xyXG4gICAgICAgIGlmIChmZWF0dXJlLmlzUmVtb3ZlZCkgcmV0dXJuIGZhbHNlO1xyXG5cclxuICAgICAgICBmb3IgKGNvbnN0IGJsb2NrIG9mIGZlYXR1cmUuYmxvY2tzKSB7XHJcbiAgICAgICAgICAgIGlmICghYmxvY2suaXNMb2FkZWQoKSkgcmV0dXJuIGZhbHNlO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgcmV0dXJuIHRydWU7XHJcbiAgICB9XHJcblxyXG4gICAgLy8gI3JlZ2lvbiBTY2FuIFF1ZXVlXHJcblxyXG4gICAgcHVibGljIHN0YXRpYyAqc2NhblN1YmNodW5rKGtleTogc3RyaW5nKSB7XHJcbiAgICAgICAgY29uc3QgZmlsdGVyOiBCbG9ja0ZpbHRlciA9IHsgaW5jbHVkZVR5cGVzOiBbLi4udGhpcy5mZWF0dXJlQmxvY2tUeXBlc10gfTtcclxuICAgICAgICBjb25zdCBsaXN0QmxvY2tWb2x1bWUgPSB0aGlzLmdldEJsb2Nrc0luU3ViY2h1bmsoa2V5LCBmaWx0ZXIpO1xyXG4gICAgICAgIGlmICghbGlzdEJsb2NrVm9sdW1lKSByZXR1cm47XHJcblxyXG4gICAgICAgIGZvciAoY29uc3QgbG9jYXRpb24gb2YgbGlzdEJsb2NrVm9sdW1lLmdldEJsb2NrTG9jYXRpb25JdGVyYXRvcigpKSB7XHJcbiAgICAgICAgICAgIGNvbnN0IHZlY3RvciA9IG5ldyBWMyhsb2NhdGlvbikuc2V0RGltZW5zaW9uKG92ZXJ3b3JsZCk7XHJcbiAgICAgICAgICAgIGlmICghdmVjdG9yKSBjb250aW51ZTtcclxuXHJcbiAgICAgICAgICAgIHRoaXMudHJ5UHJvY2Vzc0Jsb2NrQXQodmVjdG9yKTtcclxuXHJcbiAgICAgICAgICAgIHlpZWxkO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgdGhpcy5zY2FubmVkU3ViY2h1bmtzLmFkZChrZXkpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgcXVldWVTdWJjaHVua1NjYW4oc3ViY2h1bms6IFYzKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3Qga2V5ID0gc3ViY2h1bmsudG9TdHJpbmcoKTtcclxuXHJcbiAgICAgICAgaWYgKHRoaXMuc2Nhbm5lZFN1YmNodW5rcy5oYXMoa2V5KSkgcmV0dXJuO1xyXG4gICAgICAgIGlmICh0aGlzLnNjYW5RdWV1ZS5oYXMoa2V5KSkgcmV0dXJuO1xyXG5cclxuICAgICAgICB0aGlzLnNjYW5RdWV1ZS5hZGQoa2V5KTtcclxuICAgICAgICB0aGlzLmVuc3VyZVNjYW5Kb2IoKTtcclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHN0YXRpYyBlbnN1cmVTY2FuSm9iKCk6IHZvaWQge1xyXG4gICAgICAgIGlmICh0aGlzLnNjYW5Kb2JJZCAhPT0gbnVsbCkgcmV0dXJuO1xyXG4gICAgICAgIHRoaXMuc2NhbkpvYklkID0gc3lzdGVtLnJ1bkpvYih0aGlzLnByb2Nlc3NTY2FuUXVldWUoKSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBzdGF0aWMgKnByb2Nlc3NTY2FuUXVldWUoKTogR2VuZXJhdG9yPHZvaWQsIHZvaWQsIHZvaWQ+IHtcclxuICAgICAgICB3aGlsZSAodGhpcy5zY2FuUXVldWUuc2l6ZSA+IDApIHtcclxuICAgICAgICAgICAgY29uc3QgbmV4dCA9IHRoaXMuc2NhblF1ZXVlLnZhbHVlcygpLm5leHQoKS52YWx1ZSE7XHJcbiAgICAgICAgICAgIHRoaXMuc2NhblF1ZXVlLmRlbGV0ZShuZXh0KTtcclxuXHJcbiAgICAgICAgICAgIGlmICh0aGlzLnNjYW5uZWRTdWJjaHVua3MuaGFzKG5leHQpKSBjb250aW51ZTtcclxuXHJcbiAgICAgICAgICAgIHlpZWxkKiB0aGlzLnNjYW5TdWJjaHVuayhuZXh0KTtcclxuICAgICAgICAgICAgeWllbGQ7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICB0aGlzLnNjYW5Kb2JJZCA9IG51bGw7XHJcbiAgICB9XHJcblxyXG4gICAgLy8gI2VuZHJlZ2lvblxyXG5cclxuICAgIC8vICNyZWdpb24gSW52YWxpZGF0aW9uXHJcbiAgICBwcml2YXRlIHN0YXRpYyBpbnZhbGlkYXRlU3ViY2h1bmsoc3ViY2h1bms6IFYzKTogdm9pZCB7XHJcbiAgICAgICAgY29uc3Qga2V5ID0gc3ViY2h1bmsudG9TdHJpbmcoKTtcclxuXHJcbiAgICAgICAgZm9yIChjb25zdCBmZWF0dXJlVHlwZSBvZiB0aGlzLmZlYXR1cmVUeXBlcy52YWx1ZXMoKSkge1xyXG4gICAgICAgICAgICBmZWF0dXJlVHlwZS5jbGVhclByb2Nlc3NlZChrZXkpO1xyXG4gICAgICAgICAgICBmZWF0dXJlVHlwZS5jbGVhckZlYXR1cmVzKGtleSk7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICB0aGlzLnNjYW5uZWRTdWJjaHVua3MuZGVsZXRlKGtleSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBvbkJsb2NrQ2hhbmdlZChsb2NhdGlvbjogVjMsIHBlcm11dGF0aW9uOiBCbG9ja1Blcm11dGF0aW9uKTogdm9pZCB7XHJcbiAgICAgICAgLy8gRG9uJ3QgaW52YWxpZGF0ZSBjYWNoZSBpZiBpcnJlbGV2YW50IGJsb2NrIHR5cGVcclxuICAgICAgICBjb25zdCB0eXBlSWQgPSBwZXJtdXRhdGlvbi50eXBlLmlkO1xyXG4gICAgICAgIGlmICghdGhpcy5mZWF0dXJlQmxvY2tUeXBlcy5oYXModHlwZUlkKSAmJiAhdGhpcy5sYXp5RmVhdHVyZUJsb2NrVHlwZXMuaGFzKHR5cGVJZCkpIHJldHVybjtcclxuICAgICAgICBpZiAobG9jYXRpb24uZGltZW5zaW9uPy5pZCAhPT0gb3ZlcndvcmxkLmlkKSByZXR1cm47XHJcblxyXG4gICAgICAgIGNvbnN0IHN1YmNodW5rID0gdGhpcy5ibG9ja1RvU3ViY2h1bmsobG9jYXRpb24pO1xyXG4gICAgICAgIHRoaXMuaW52YWxpZGF0ZVN1YmNodW5rKHN1YmNodW5rKTtcclxuICAgICAgICB0aGlzLnF1ZXVlU3ViY2h1bmtTY2FuKHN1YmNodW5rKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGlzU3ViY2h1bmtJbnZhbGlkKHN1YmNodW5rS2V5OiBzdHJpbmcpOiBib29sZWFuIHtcclxuICAgICAgICByZXR1cm4gIXRoaXMuc2Nhbm5lZFN1YmNodW5rcy5oYXMoc3ViY2h1bmtLZXkpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgdHJ5UHJvY2Vzc0Jsb2NrQXQobG9jYXRpb246IFYzLCBmb3JjZTogYm9vbGVhbiA9IGZhbHNlKTogRmVhdHVyZSB8IG51bGwge1xyXG4gICAgICAgIGNvbnN0IGJsb2NrID0gbG9jYXRpb24uZGltZW5zaW9uIS5nZXRCbG9jayhsb2NhdGlvbik7XHJcbiAgICAgICAgaWYgKCFibG9jaykgcmV0dXJuIG51bGw7XHJcblxyXG4gICAgICAgIGNvbnN0IGNhY2hlZEJsb2NrID0gY3JlYXRlQ2FjaGVkUHJveHkoYmxvY2spO1xyXG5cclxuICAgICAgICBmb3IgKGNvbnN0IGZlYXR1cmVUeXBlIG9mIHRoaXMuZmVhdHVyZVR5cGVzLnZhbHVlcygpKSB7XHJcbiAgICAgICAgICAgIGlmIChmZWF0dXJlVHlwZS5pc0xhenkpIGNvbnRpbnVlO1xyXG5cclxuICAgICAgICAgICAgY29uc3QgZmVhdHVyZSA9IGZlYXR1cmVUeXBlLnRyeVByb2Nlc3NCbG9jayhjYWNoZWRCbG9jaywgZm9yY2UpO1xyXG4gICAgICAgICAgICBpZiAoIWZlYXR1cmUpIGNvbnRpbnVlO1xyXG5cclxuICAgICAgICAgICAgZmVhdHVyZVR5cGUuYWRkRmVhdHVyZShmZWF0dXJlKTtcclxuICAgICAgICAgICAgcmV0dXJuIGZlYXR1cmU7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICByZXR1cm4gbnVsbDtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGdldEZlYXR1cmVBdExvY2F0aW9uKGxvY2F0aW9uOiBWMyk6IEZlYXR1cmUgfCBudWxsIHtcclxuICAgICAgICBjb25zdCBsb2NhdGlvbktleSA9IGxvY2F0aW9uLnRvU3RyaW5nKCk7XHJcblxyXG4gICAgICAgIGZvciAoY29uc3QgZmVhdHVyZVR5cGUgb2YgdGhpcy5mZWF0dXJlVHlwZXMudmFsdWVzKCkpIHtcclxuICAgICAgICAgICAgY29uc3QgZmVhdHVyZSA9IGZlYXR1cmVUeXBlLmdldEZlYXR1cmVBdExvY2F0aW9uKGxvY2F0aW9uS2V5KTtcclxuICAgICAgICAgICAgaWYgKGZlYXR1cmUpIHJldHVybiBmZWF0dXJlO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgcmV0dXJuIG51bGw7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBnZXRMYXp5RmVhdHVyZUF0TG9jYXRpb24obG9jYXRpb246IFYzKTogRmVhdHVyZSB8IG51bGwge1xyXG4gICAgICAgIGNvbnN0IGRpbWVuc2lvbiA9IGxvY2F0aW9uLmRpbWVuc2lvbiA/PyBvdmVyd29ybGQ7XHJcbiAgICAgICAgY29uc3QgYmxvY2sgPSBkaW1lbnNpb24uZ2V0QmxvY2sobG9jYXRpb24pO1xyXG4gICAgICAgIGlmICghYmxvY2spIHJldHVybiBudWxsO1xyXG5cclxuICAgICAgICBjb25zdCBjYWNoZWRCbG9jayA9IGNyZWF0ZUNhY2hlZFByb3h5KGJsb2NrKTtcclxuXHJcbiAgICAgICAgZm9yIChjb25zdCBmZWF0dXJlVHlwZSBvZiB0aGlzLmZlYXR1cmVUeXBlcy52YWx1ZXMoKSkge1xyXG4gICAgICAgICAgICBpZiAoIWZlYXR1cmVUeXBlLmlzTGF6eSkgY29udGludWU7XHJcbiAgICAgICAgICAgIGlmICghZmVhdHVyZVR5cGUuc2VhcmNoQmxvY2tUeXBlcy5pbmNsdWRlcyhjYWNoZWRCbG9jay50eXBlSWQpKSBjb250aW51ZTtcclxuXHJcbiAgICAgICAgICAgIGNvbnN0IGZlYXR1cmUgPSBmZWF0dXJlVHlwZS50cnlQcm9jZXNzQmxvY2soY2FjaGVkQmxvY2spO1xyXG4gICAgICAgICAgICBpZiAoIWZlYXR1cmUpIGNvbnRpbnVlO1xyXG5cclxuICAgICAgICAgICAgdGhpcy5hZGRMYXp5RmVhdHVyZShmZWF0dXJlVHlwZSwgZmVhdHVyZSk7XHJcbiAgICAgICAgICAgIHJldHVybiBmZWF0dXJlO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgcmV0dXJuIG51bGw7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBhZGRMYXp5RmVhdHVyZSh0eXBlOiBGZWF0dXJlVHlwZSwgZmVhdHVyZTogRmVhdHVyZSk6IHZvaWQge1xyXG4gICAgICAgIHR5cGUuYWRkRmVhdHVyZShmZWF0dXJlKTtcclxuICAgICAgICBjb25zdCBzdWJjaHVuayA9IEZlYXR1cmVDYWNoZS5ibG9ja1RvU3ViY2h1bmsoZmVhdHVyZS5yb290KTtcclxuICAgICAgICB0aGlzLmxhenlTY2FubmVkU3ViY2h1bmtzLmFkZChzdWJjaHVuay50b1N0cmluZygpKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlbW92ZUZlYXR1cmUoZmVhdHVyZTogRmVhdHVyZSk6IHZvaWQge1xyXG4gICAgICAgIGNvbnN0IGZlYXR1cmVUeXBlID0gdGhpcy5mZWF0dXJlVHlwZXMuZ2V0KGZlYXR1cmUudHlwZSk7XHJcbiAgICAgICAgZmVhdHVyZVR5cGU/LnJlbW92ZUZlYXR1cmUoZmVhdHVyZSk7XHJcbiAgICAgICAgZmVhdHVyZS5pc1JlbW92ZWQgPSB0cnVlO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgZ2V0RmVhdHVyZUJ5SWQoaWQ6IHN0cmluZyk6IEZlYXR1cmUgfCBudWxsIHtcclxuICAgICAgICBmb3IgKGNvbnN0IGZlYXR1cmVUeXBlIG9mIHRoaXMuZmVhdHVyZVR5cGVzLnZhbHVlcygpKSB7XHJcbiAgICAgICAgICAgIGNvbnN0IGZlYXR1cmUgPSBmZWF0dXJlVHlwZS5nZXRGZWF0dXJlQnlJZChpZCk7XHJcbiAgICAgICAgICAgIGlmIChmZWF0dXJlKSByZXR1cm4gZmVhdHVyZTtcclxuICAgICAgICB9XHJcbiAgICAgICAgcmV0dXJuIG51bGw7XHJcbiAgICB9XHJcbiAgICAvLyAjZW5kcmVnaW9uXHJcblxyXG4gICAgLy8gI3JlZ2lvbiBQZXJzaXN0ZW5jZVxyXG4gICAgcHVibGljIHN0YXRpYyBwdXJnZVVubG9hZGVkU3ViY2h1bmtzKCk6IHZvaWQge1xyXG4gICAgICAgIGlmICh0aGlzLnB1cmdlSm9iSWQgIT09IG51bGwpIHJldHVybjtcclxuICAgICAgICB0aGlzLnB1cmdlSm9iSWQgPSBzeXN0ZW0ucnVuSm9iKHRoaXMucnVuUHVyZ2UoKSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHJpdmF0ZSBzdGF0aWMgKnJ1blB1cmdlKCk6IEdlbmVyYXRvcjx2b2lkLCB2b2lkLCB2b2lkPiB7XHJcbiAgICAgICAgY29uc3QgcHVyZ2VSYWRpdXMgPSBGZWF0dXJlQ2FjaGVEYXRhLlB1cmdlUmFkaXVzO1xyXG5cclxuICAgICAgICBjb25zdCBwbGF5ZXJTdWJjaHVua3MgPSBQbGF5ZXJzQ2FjaGUuZ2V0QWxsUGxheWVyRW50aXRpZXMoKS5tYXAoKHApID0+IHRoaXMuYmxvY2tUb1N1YmNodW5rKFYzLmZyb21FbnRpdHkocCwgdHJ1ZSkpKTtcclxuXHJcbiAgICAgICAgY29uc3Qga2V5cyA9IFsuLi50aGlzLnNjYW5uZWRTdWJjaHVua3Mua2V5cygpLCAuLi50aGlzLmxhenlTY2FubmVkU3ViY2h1bmtzLmtleXMoKV07XHJcblxyXG4gICAgICAgIGZvciAoY29uc3Qga2V5IG9mIGtleXMpIHtcclxuICAgICAgICAgICAgY29uc3Qgc3ViY2h1bmsgPSBWMy5mcm9tU3RyaW5nKGtleSk7XHJcblxyXG4gICAgICAgICAgICBjb25zdCBpc05lYXJBbnlQbGF5ZXIgPSBwbGF5ZXJTdWJjaHVua3Muc29tZSgoc2MpID0+IHtcclxuICAgICAgICAgICAgICAgIGNvbnN0IGR4ID0gTWF0aC5hYnMoc3ViY2h1bmsueCAtIHNjLngpO1xyXG4gICAgICAgICAgICAgICAgY29uc3QgZHogPSBNYXRoLmFicyhzdWJjaHVuay56IC0gc2Mueik7XHJcbiAgICAgICAgICAgICAgICByZXR1cm4gZHggPD0gcHVyZ2VSYWRpdXMgJiYgZHogPD0gcHVyZ2VSYWRpdXM7XHJcbiAgICAgICAgICAgIH0pO1xyXG5cclxuICAgICAgICAgICAgaWYgKCFpc05lYXJBbnlQbGF5ZXIpIHRoaXMuaW52YWxpZGF0ZVN1YmNodW5rKHN1YmNodW5rKTtcclxuXHJcbiAgICAgICAgICAgIHlpZWxkO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgdGhpcy5wdXJnZUpvYklkID0gbnVsbDtcclxuICAgIH1cclxuICAgIC8vICNlbmRyZWdpb25cclxuXHJcbiAgICAvLyAjcmVnaW9uIFV0aWxpdGllc1xyXG4gICAgcHVibGljIHN0YXRpYyBnZXRCbG9ja3NJblN1YmNodW5rKHN1YmNodW5rS2V5OiBzdHJpbmcsIGZpbHRlcjogQmxvY2tGaWx0ZXIpOiBMaXN0QmxvY2tWb2x1bWUgfCBudWxsIHtcclxuICAgICAgICBjb25zdCBzdWJjaHVua0Nvcm5lciA9IHRoaXMuc3ViY2h1bmtUb0Jsb2NrKFYzLmZyb21TdHJpbmcoc3ViY2h1bmtLZXkpKTtcclxuICAgICAgICBpZiAoIXN1YmNodW5rQ29ybmVyKSByZXR1cm4gbnVsbDtcclxuXHJcbiAgICAgICAgY29uc3QgZGltZW5zaW9uID0gc3ViY2h1bmtDb3JuZXIuZGltZW5zaW9uID8/IG92ZXJ3b3JsZDtcclxuICAgICAgICBpZiAoIXN1YmNodW5rQ29ybmVyLmlzTG9hZGVkKCkpIHJldHVybiBudWxsO1xyXG5cclxuICAgICAgICBjb25zdCBzaXplID0gbmV3IFYzKEZlYXR1cmVDYWNoZURhdGEuU3ViY2h1bmtTaXplIC0gMSk7XHJcbiAgICAgICAgY29uc3Qgdm9sdW1lID0gVm9sdW1lLmZyb21TaXplKHNpemUsIGZhbHNlKS5vZmZzZXQoc3ViY2h1bmtDb3JuZXIpO1xyXG4gICAgICAgIGNvbnN0IGJsb2NrVm9sdW1lID0gdm9sdW1lLnRvQmxvY2tWb2x1bWUoKTtcclxuXHJcbiAgICAgICAgcmV0dXJuIGRpbWVuc2lvbi5nZXRCbG9ja3MoYmxvY2tWb2x1bWUsIGZpbHRlciwgdHJ1ZSk7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBibG9ja1RvU3ViY2h1bmsobG9jYXRpb246IFYzKTogVjMge1xyXG4gICAgICAgIGNvbnN0IHNpemUgPSBGZWF0dXJlQ2FjaGVEYXRhLlN1YmNodW5rU2l6ZTtcclxuICAgICAgICByZXR1cm4gbG9jYXRpb24uJC5kaXZpZGUoc2l6ZSkuZmxvb3IoKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIHN1YmNodW5rVG9CbG9jayhsb2NhdGlvbjogVjMpOiBWMyB7XHJcbiAgICAgICAgY29uc3Qgc2l6ZSA9IEZlYXR1cmVDYWNoZURhdGEuU3ViY2h1bmtTaXplO1xyXG4gICAgICAgIHJldHVybiBsb2NhdGlvbi5tdWx0aXBseShzaXplKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIHRvSlNPTigpOiBGZWF0dXJlQ2FjaGVEZWJ1ZyB7XHJcbiAgICAgICAgY29uc3QganNvbjogRmVhdHVyZUNhY2hlRGVidWcgPSB7fTtcclxuXHJcbiAgICAgICAgZm9yIChjb25zdCBrZXkgb2YgdGhpcy5zY2FubmVkU3ViY2h1bmtzLmtleXMoKSkge1xyXG4gICAgICAgICAgICBjb25zdCBzdWJjaHVua0pzb246IEZlYXR1cmVDYWNoZURlYnVnW3N0cmluZ10gPSB7fTtcclxuXHJcbiAgICAgICAgICAgIGZvciAoY29uc3QgZmVhdHVyZVR5cGUgb2YgdGhpcy5mZWF0dXJlVHlwZXMudmFsdWVzKCkpIHtcclxuICAgICAgICAgICAgICAgIGNvbnN0IGZlYXR1cmVzID0gZmVhdHVyZVR5cGUuZ2V0RmVhdHVyZXMoa2V5KTtcclxuXHJcbiAgICAgICAgICAgICAgICBpZiAoZmVhdHVyZXMubGVuZ3RoID09PSAwKSBjb250aW51ZTtcclxuXHJcbiAgICAgICAgICAgICAgICBjb25zdCBmZWF0dXJlVHlwZUpzb246IEZlYXR1cmVDYWNoZURlYnVnW3N0cmluZ11bc3RyaW5nXSA9IHt9O1xyXG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBmZWF0dXJlIG9mIGZlYXR1cmVzKSB7XHJcbiAgICAgICAgICAgICAgICAgICAgZmVhdHVyZVR5cGVKc29uW2ZlYXR1cmUuaWRdID0ge1xyXG4gICAgICAgICAgICAgICAgICAgICAgICByb290OiBmZWF0dXJlLnJvb3QsXHJcbiAgICAgICAgICAgICAgICAgICAgICAgIGJsb2NrczogZmVhdHVyZS5ibG9ja3MsXHJcbiAgICAgICAgICAgICAgICAgICAgfTtcclxuICAgICAgICAgICAgICAgIH1cclxuICAgICAgICAgICAgICAgIHN1YmNodW5rSnNvbltmZWF0dXJlVHlwZS5pZGVudGlmaWVyXSA9IGZlYXR1cmVUeXBlSnNvbjtcclxuICAgICAgICAgICAgfVxyXG5cclxuICAgICAgICAgICAgaWYgKE9iamVjdC5rZXlzKHN1YmNodW5rSnNvbikubGVuZ3RoID4gMCkganNvbltrZXldID0gc3ViY2h1bmtKc29uO1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgcmV0dXJuIGpzb247XHJcbiAgICB9XHJcbiAgICAvLyAjZW5kcmVnaW9uXHJcbn1cclxuIl0sIm5hbWVzIjpbInN5c3RlbSIsIkZlYXR1cmVDYWNoZURhdGEiLCJGZWF0dXJlVHlwZVJlZ2lzdHJ5IiwiVjMiLCJWb2x1bWUiLCJjcmVhdGVDYWNoZWRQcm94eSIsIkZlYXR1cmVDYWNoZSIsImluaXQiLCJmZWF0dXJlVHlwZUNsYXNzIiwiaW5zdGFuY2UiLCJmZWF0dXJlVHlwZXMiLCJzZXQiLCJpZGVudGlmaWVyIiwidHlwZXMiLCJpc0xhenkiLCJsYXp5RmVhdHVyZUJsb2NrVHlwZXMiLCJmZWF0dXJlQmxvY2tUeXBlcyIsImJsb2NrVHlwZSIsInNlYXJjaEJsb2NrVHlwZXMiLCJhZGQiLCJFdmVudFN1YnNjcmliZXIiLCJzdWJzY3JpYmUiLCJlIiwib25CbG9ja0NoYW5nZWQiLCJmcm9tQmxvY2siLCJibG9jayIsInBlcm11dGF0aW9uIiwiYnJva2VuQmxvY2tQZXJtdXRhdGlvbiIsImdldEZlYXR1cmVUeXBlIiwiZmVhdHVyZVR5cGUiLCJ0eXBlIiwiZ2V0IiwiRXJyb3IiLCJpc0ZlYXR1cmVMb2NrZWRCeU90aGVyIiwiZmVhdHVyZSIsImVudGl0eUlkIiwibG9ja2VkQnkiLCJpc0ZlYXR1cmVWYWxpZCIsImlzUmVtb3ZlZCIsImJsb2NrcyIsImlzTG9hZGVkIiwic2NhblN1YmNodW5rIiwia2V5IiwiZmlsdGVyIiwiaW5jbHVkZVR5cGVzIiwibGlzdEJsb2NrVm9sdW1lIiwiZ2V0QmxvY2tzSW5TdWJjaHVuayIsImxvY2F0aW9uIiwiZ2V0QmxvY2tMb2NhdGlvbkl0ZXJhdG9yIiwidmVjdG9yIiwic2V0RGltZW5zaW9uIiwib3ZlcndvcmxkIiwidHJ5UHJvY2Vzc0Jsb2NrQXQiLCJzY2FubmVkU3ViY2h1bmtzIiwicXVldWVTdWJjaHVua1NjYW4iLCJzdWJjaHVuayIsInRvU3RyaW5nIiwiaGFzIiwic2NhblF1ZXVlIiwiZW5zdXJlU2NhbkpvYiIsInNjYW5Kb2JJZCIsInJ1bkpvYiIsInByb2Nlc3NTY2FuUXVldWUiLCJzaXplIiwibmV4dCIsInZhbHVlcyIsInZhbHVlIiwiZGVsZXRlIiwiaW52YWxpZGF0ZVN1YmNodW5rIiwiY2xlYXJQcm9jZXNzZWQiLCJjbGVhckZlYXR1cmVzIiwidHlwZUlkIiwiaWQiLCJkaW1lbnNpb24iLCJibG9ja1RvU3ViY2h1bmsiLCJpc1N1YmNodW5rSW52YWxpZCIsInN1YmNodW5rS2V5IiwiZm9yY2UiLCJnZXRCbG9jayIsImNhY2hlZEJsb2NrIiwidHJ5UHJvY2Vzc0Jsb2NrIiwiYWRkRmVhdHVyZSIsImdldEZlYXR1cmVBdExvY2F0aW9uIiwibG9jYXRpb25LZXkiLCJnZXRMYXp5RmVhdHVyZUF0TG9jYXRpb24iLCJpbmNsdWRlcyIsImFkZExhenlGZWF0dXJlIiwicm9vdCIsImxhenlTY2FubmVkU3ViY2h1bmtzIiwicmVtb3ZlRmVhdHVyZSIsImdldEZlYXR1cmVCeUlkIiwicHVyZ2VVbmxvYWRlZFN1YmNodW5rcyIsInB1cmdlSm9iSWQiLCJydW5QdXJnZSIsInB1cmdlUmFkaXVzIiwiUHVyZ2VSYWRpdXMiLCJwbGF5ZXJTdWJjaHVua3MiLCJQbGF5ZXJzQ2FjaGUiLCJnZXRBbGxQbGF5ZXJFbnRpdGllcyIsIm1hcCIsInAiLCJmcm9tRW50aXR5Iiwia2V5cyIsImZyb21TdHJpbmciLCJpc05lYXJBbnlQbGF5ZXIiLCJzb21lIiwic2MiLCJkeCIsIk1hdGgiLCJhYnMiLCJ4IiwiZHoiLCJ6Iiwic3ViY2h1bmtDb3JuZXIiLCJzdWJjaHVua1RvQmxvY2siLCJTdWJjaHVua1NpemUiLCJ2b2x1bWUiLCJmcm9tU2l6ZSIsIm9mZnNldCIsImJsb2NrVm9sdW1lIiwidG9CbG9ja1ZvbHVtZSIsImdldEJsb2NrcyIsIiQiLCJkaXZpZGUiLCJmbG9vciIsIm11bHRpcGx5IiwidG9KU09OIiwianNvbiIsInN1YmNodW5rSnNvbiIsImZlYXR1cmVzIiwiZ2V0RmVhdHVyZXMiLCJsZW5ndGgiLCJmZWF0dXJlVHlwZUpzb24iLCJPYmplY3QiLCJTZXQiLCJNYXAiXSwibWFwcGluZ3MiOiJBQUFBLFNBQXlEQSxNQUFNLFFBQVEsb0JBQW9CO0FBQzNGLE9BQU9DLHNCQUFzQix3QkFBd0I7QUFFckQsT0FBT0MseUJBQXlCLG1DQUFtQztBQUNuRSxPQUFPQyxRQUFRLHFCQUFxQjtBQUNwQyxPQUFPQyxZQUFZLHlCQUF5QjtBQUU1QyxTQUFTQyxpQkFBaUIsUUFBUSxzQkFBc0I7QUFJekMsTUFBTUM7SUFXakIsT0FBY0MsT0FBYTtRQUN2QixLQUFLLE1BQU1DLG9CQUFvQk4sb0JBQXFCO1lBQ2hELE1BQU1PLFdBQVcsSUFBSUQ7WUFDckIsSUFBSSxDQUFDRSxZQUFZLENBQUNDLEdBQUcsQ0FBQ0YsU0FBU0csVUFBVSxFQUFFSDtZQUMzQyxNQUFNSSxRQUFRSixTQUFTSyxNQUFNLEdBQUcsSUFBSSxDQUFDQyxxQkFBcUIsR0FBRyxJQUFJLENBQUNDLGlCQUFpQjtZQUNuRixLQUFLLE1BQU1DLGFBQWFSLFNBQVNTLGdCQUFnQixDQUFFTCxNQUFNTSxHQUFHLENBQUNGO1FBQ2pFO1FBRUFHLGdCQUFnQkMsU0FBUyxDQUFDLG9CQUFvQixvQkFBb0IsQ0FBQ0M7WUFDL0QsSUFBSSxDQUFDQyxjQUFjLENBQUNwQixHQUFHcUIsU0FBUyxDQUFDRixFQUFFRyxLQUFLLEVBQUUsT0FBT0gsRUFBRUcsS0FBSyxDQUFDQyxXQUFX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