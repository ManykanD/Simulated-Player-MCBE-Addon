import { system } from '@minecraft/server';

/**
 * Base class for every value a brain can read about its entity.
 *
 * A context variable caches its value for `invalidationDuration` ticks so that
 * N procedures can ask for the same reading (health, light level, threats...)
 * without paying for N world queries.
 *
 * Subclasses only need to implement `computeValue()` and (optionally) set
 * `invalidationDuration` / `isLazy`.
 */
class EntityContextVar {
    /** Instance accessor for the identifier */ get identifier() {
        return this.constructor.identifier;
    }

    /**
     * Called every game tick to update non-lazy variables.
     * Lazy variables skip this and only update on access.
     */
    onTick() {
        if (this.isLazy) return;
        this.updateCacheIfInvalid();
    }

    /**
     * Checks if the cache has expired and updates it if necessary.
     */
    updateCacheIfInvalid() {
        const elapsedTime = system.currentTick - this.lastUpdateTimestamp;
        if (elapsedTime < this.invalidationDuration) return;
        this.updateCache();
    }

    /**
     * Recomputes and caches the variable's value, updating the timestamp.
     */
    updateCache() {
        this.cachedValue = this.computeValue();
        this.lastUpdateTimestamp = system.currentTick;
        return this.cachedValue;
    }

    /** Force the next `value` access to recompute. */
    invalidate() {
        this.lastUpdateTimestamp = -Infinity;
    }

    /**
     * Gets the current value of this variable, updating the cache if needed.
     * @returns {*}
     */
    get value() {
        try {
            this.updateCacheIfInvalid();
        } catch (error) {
            // A reading that cannot be taken right now (unloaded chunk, missing
            // component) must not take the routine that asked for it down.
            this.lastError = String(error?.message ?? error);
            return undefined;
        }
        return this.cachedValue;
    }

    /**
     * @param {import('@minecraft/server').Entity} entity The entity this variable reads from.
     * @param {import('./EntityContext.js').EntityContext} context The owning context.
     */
    constructor(entity, context) {
        /** Timestamp of the last cache update */ this.lastUpdateTimestamp = -Infinity;
        /** Cached value, `undefined` until the first read */ this.cachedValue = undefined;
        /** Ticks a value stays valid. 0 = recompute every access. */
        this.invalidationDuration = 0;
        /** Lazy variables never tick, they only recompute when read. */
        this.isLazy = false;
        /** The identifier used by `context.get(identifier)` */
        this.entity = entity ?? null;
        this.context = context ?? null;
    }

    /** Override: read the value from the world. */
    computeValue() {
        return undefined;
    }
}
export { EntityContextVar as default };
