/**
 * Lets any code that writes a real player container directly drop the
 * PlayerInventoryAdapter tick cache. This module has no imports, so code
 * that the adapter itself imports can use it without a cycle.
 */
const invalidators = new Map();

/** @param {string} entityId @param {() => void} invalidate */
export function registerPlayerInventoryInvalidator(entityId, invalidate) {
    if (entityId && typeof invalidate === "function") invalidators.set(entityId, invalidate);
}

export function unregisterPlayerInventoryInvalidator(entityId, invalidate) {
    if (invalidators.get(entityId) === invalidate) invalidators.delete(entityId);
}

/** Drop the adapter cache for this entity, if it has one. */
export function invalidatePlayerInventory(entity) {
    if (!entity?.id) return;
    invalidators.get(entity.id)?.();
}

/** Drop the adapter cache for an entity id. */
export function invalidatePlayerInventoryById(entityId) {
    if (entityId) invalidators.get(entityId)?.();
}
