export class Store {
    /**
     * @param {string} storeName Unique name for this store data provider.
     * @param {Object} [defaults={}] Default properties for this store.
     */
    constructor(storeName, defaults = {}) {
        if (this.constructor === Store) {
            throw new TypeError("Abstract class 'Store' cannot be instantiated directly.");
        }
        this.storeName = storeName;
        this.defaults = defaults;
        this.cache = new Map();

        // Standardized temporary in-memory layout
        this.temporaryStorage = new Map();
        this.temporary = {
            get: (target, key) => {
                let targetMap = this.temporaryStorage.get(target);
                if (!targetMap) {
                    targetMap = new Map();
                    this.temporaryStorage.set(target, targetMap);
                }
                if (!targetMap.has(key)) targetMap.set(key, this.defaults[key]);
                return targetMap.get(key);
            },
            set: (target, key, value) => {
                let targetMap = this.temporaryStorage.get(target);
                if (!targetMap) {
                    targetMap = new Map();
                    this.temporaryStorage.set(target, targetMap);
                }
                targetMap.set(key, value);
            }
        };
    }

    // Abstract methods: Child classes MUST define HOW to load and save to their specific source
    loadFromSource(target, key) { throw new Error("Method 'loadFromSource()' must be implemented."); }
    saveToSource(target, key, value) { throw new Error("Method 'saveToSource()' must be implemented."); }

    /**
     * Get a value for any target context, falling back to disk/source on a cache miss.
     */
    get(target, key) {
        let targetMap = this.cache.get(target);
        if (!targetMap) {
            targetMap = new Map();
            this.cache.set(target, targetMap);
        }

        if (!targetMap.has(key)) {
            const savedValue = this.loadFromSource(target, key);
            if (savedValue === undefined) {
                const defaultValue = this.defaults[key];
                targetMap.set(key, defaultValue);
                this.saveToSource(target, key, defaultValue);
                return defaultValue;
            }
            targetMap.set(key, savedValue);
            return savedValue;
        }

        return targetMap.get(key);
    }

    /**
     * Update a value for any target context across both memory and disk source.
     */
    set(target, key, value) {
        let targetMap = this.cache.get(target);
        if (!targetMap) {
            targetMap = new Map();
            this.cache.set(target, targetMap);
        }
        targetMap.set(key, value);
        this.saveToSource(target, key, value);
    }
}
