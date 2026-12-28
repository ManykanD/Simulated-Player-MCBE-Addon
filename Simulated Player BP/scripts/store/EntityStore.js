import { system } from "@minecraft/server";
import { Store } from "../library/Store.js";
import { PersistentProperties, TemporaryProperties } from "./EntityProperties.js";

/**
 * EntityStore is a Store. AI Players mirrors some of these keys into entity
 * properties on its custom mob. A Simulated Player is a player, so the values
 * stay in this store and in dynamic properties.
 */
class EntityStoreImpl extends Store {
    constructor() {
        super("entity", PersistentProperties);
    }

    loadFromSource(entity, key) {
        if (!entity) return undefined;
        try {
            const saved = entity.getDynamicProperty(key);
            if (saved === undefined) return undefined;
            const fallback = this.defaults[key];
            if (fallback && typeof fallback === "object" && typeof saved === "string") {
                try { return JSON.parse(saved); } catch { return fallback; }
            }
            return saved;
        } catch { return undefined; }
    }

    saveToSource(entity, key, value) {
        if (!entity) return;
        try {
            const encoded = value && typeof value === "object" ? JSON.stringify(value) : value;
            entity.setDynamicProperty(key, encoded);
        } catch { /* keep the memory copy */ }
    }

    setOwner(entity, owner) { this.set(entity, "LinkedOwnerId", owner?.id ?? ""); }

    getOwner(entity) {
        const id = this.get(entity, "LinkedOwnerId");
        if (!id) return undefined;
        try { return entity.dimension.getEntities({}).find(candidate => candidate.id === id); }
        catch { return undefined; }
    }

    linkEntities(entity1, entity2, linkId = "linkIdDefault") {
        this.set(entity1, linkId, entity2?.id ?? "");
        this.set(entity2, linkId, entity1?.id ?? "");
    }

    getLinkedEntity(entity, linkId = "linkIdDefault") {
        const id = this.get(entity, linkId);
        if (!id) return undefined;
        try {
            const other = entity.dimension.getEntities({}).find(candidate => candidate.id === id);
            return other && this.get(other, linkId) === entity.id ? other : undefined;
        } catch { return undefined; }
    }

    resetLink(entity, linkId = "linkIdDefault") { this.set(entity, linkId, ""); }

    isInArray(entity, key, value) {
        const array = this.get(entity, key);
        return Array.isArray(array) && array.includes(value);
    }

    pushToArray(entity, key, value, unique = true) {
        const array = this.get(entity, key);
        const next = Array.isArray(array) ? array.slice() : [];
        if (unique && next.includes(value)) return;
        next.push(value);
        this.set(entity, key, next);
    }

    removeFromArray(entity, key, value) {
        const array = this.get(entity, key);
        if (!Array.isArray(array)) return;
        this.set(entity, key, array.filter(item => item !== value));
    }
}

class TemporaryStore extends Store {
    constructor() { super("entity-temp", TemporaryProperties); }
    loadFromSource() { return undefined; }
    saveToSource() {}
}

const persistent = new EntityStoreImpl();
const temporaryStore = new TemporaryStore();

export const EntityStore = persistent;
EntityStore.temporary = temporaryStore.temporary;
EntityStore.init = function () {
    if (this._gcStarted) return;
    this._gcStarted = true;
    system.runInterval(() => {
        for (const entity of persistent.cache.keys()) {
            try { if (!entity?.isValid) persistent.cache.delete(entity); } catch { persistent.cache.delete(entity); }
        }
    }, 40);
};

globalThis.EntityStore = EntityStore;
export default EntityStore;
