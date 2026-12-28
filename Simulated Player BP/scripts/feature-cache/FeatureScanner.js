import { system, world } from "@minecraft/server";
import FeatureCacheData from "../data/FeatureCacheData.js";
import FeatureCache from "./FeatureCache.js";
import V3 from "../helpers/vectors/V3.js";
import { MathUtil } from "../utils/MathUtil.js";

/**
 * Keeps the shared feature cache warm around a simulated player.
 * AI Players queues these scans as a generator so large scan areas do not
 * monopolize one script tick. The brain drives this scanner for SimulatedPlayer.
 */
export class FeatureScanner {
    /** @param {import('@minecraft/server').Entity} entity */
    constructor(entity) {
        this.entity = entity;
        // Use world ticks rather than process-call counts: the brain may be
        // intentionally throttled, but feature scan cadence is time-based.
        // Stagger scans per bot (same idea as AI Players isCurrentTickNth) so
        // many bots do not queue nearby subchunks on the same tick.
        this.nextScanTick = system.currentTick + MathUtil.hashPositiveInt(entity.id ?? "") % FeatureCacheData.ScanInterval;
        this.lastSubchunkKey = null;
        this.queueJobId = null;
    }

    tick() {
        if (!this.entity?.isValid) return;
        const now = system.currentTick;
        if (now < this.nextScanTick) return;
        this.nextScanTick = now + FeatureCacheData.ScanInterval;
        this.queueNearby();
    }

    /** Queue a rolling region around the player when it enters a new subchunk. */
    queueNearby() {
        const entity = this.entity;
        if (!entity?.isValid) return;
        const location = entity.location;
        if (!location || typeof location.x !== "number") return;

        const dimension = entity.dimension ?? world.getDimension("overworld");
        const overworld = world.getDimension("overworld");
        if (!dimension || !overworld || dimension.id !== overworld.id) return;

        const position = new V3(location.x, location.y, location.z).setDimension(dimension);
        const currentSubchunk = FeatureCache.blockToSubchunk(position);
        const currentKey = currentSubchunk.toString();
        if (this.lastSubchunkKey === currentKey) return;

        this.lastSubchunkKey = currentKey;
        FeatureCache.purgeUnloadedSubchunks();

        // A moving player should not leave an old, far-away scan job running.
        if (this.queueJobId !== null) {
            try { system.clearJob(this.queueJobId); } catch {}
            this.queueJobId = null;
        }
        this.queueJobId = system.runJob(this.queueNearbySubchunks(position));
    }

    *queueNearbySubchunks(location) {
        const size = FeatureCacheData.SubchunkSize;
        const center = FeatureCache.blockToSubchunk(location);
        const radius = FeatureCacheData.ScanRadius;
        const minY = Math.floor(FeatureCacheData.ScanMinHeight / size);
        const maxY = Math.ceil(FeatureCacheData.ScanMaxHeight / size);

        for (let x = center.x - radius; x <= center.x + radius; x++) {
            for (let y = minY; y <= maxY; y++) {
                for (let z = center.z - radius; z <= center.z + radius; z++) {
                    if (!this.entity?.isValid) {
                        this.queueJobId = null;
                        return;
                    }
                    const subchunk = new V3(x, y, z).setDimension(location.dimension);
                    FeatureCache.queueSubchunkScan(subchunk);
                    yield;
                }
            }
        }
        this.queueJobId = null;
    }
}

export default FeatureScanner;
