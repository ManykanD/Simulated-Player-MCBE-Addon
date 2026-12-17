import { getMobComponent } from "../player-brain/Support/BrainComponents.js";
import { StateComponent } from './StateComponent.js';
import RotationHelper from "../helpers/RotationHelper.js";

/** How long a need_* request stays valid (ticks): 30 seconds. */
const NEED_FLAG_TTL = 20 * 30;

function ensureMobComponentLookup(entity, context) {
    if (!entity || typeof entity.getMobComponent === "function") return entity;

    // MobComponentManager normally installs Entity.prototype.getMobComponent.
    // Keep a per-instance fallback for runtimes where prototype patching is not
    // available, but never Proxy a native Entity/SimulatedPlayer: identity and
    // native method receivers must remain the original engine object.
    try {
        Object.defineProperty(entity, "getMobComponent", {
            value: function(name) { return getMobComponent(this, name, context); },
            configurable: true,
            writable: false,
            enumerable: false,
        });
    } catch {
        // The manager's prototype method remains the normal path. If the engine
        // object is non-extensible and unpatched, leave it untouched rather than
        // wrapping it in a Proxy and changing its identity.
    }
    return entity;
}

export class EntityContext {
    constructor(entity, options = {}) {
        this._rawEntity = entity;
        this.entity = ensureMobComponentLookup(entity, this);
        // `entity` is always the raw @minecraft/server-gametest SimulatedPlayer
        // (or other native Entity). `controller` is the ArtificialPlayer convenience
        // wrapper and must never replace the entity in context variables.
        this.controller = options.controller ?? null;
        this.owner = options.owner ?? null;
        this.vars = new Map();
        this.stateComponent = null;
        this.brain = null;
        this.blackboard = new Map();
    }

    // AI Players' EntityContext.actor is its actual Entity. Keep that contract.
    get actor() { return this.entity; }

    /**
     * Look helper for the native entity. SimulatedPlayer inherits Entity but
     * this runtime does not implement Entity.lookAt for players; use its native
     * GameTest lookAtEntity/lookAtBlock/lookAtLocation methods instead.
     */
    lookAt(target) {
        const entity = this.entity;
        if (!entity?.isValid || !target) return false;

        const controller = this.controller?.entity === entity ? this.controller : entity;
        try {
            if (target?.id && typeof entity.lookAtEntity === "function") {
                entity.lookAtEntity(target, "Continuous");
                return true;
            }
            if (target?.permutation && typeof entity.lookAtBlock === "function") {
                const location = target.location;
                entity.lookAtBlock({ x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) }, "Continuous");
                return true;
            }

            const location = target?.location ?? target;
            if (!location || !Number.isFinite(Number(location.x)) ||
                !Number.isFinite(Number(location.y)) || !Number.isFinite(Number(location.z))) return false;
            const point = { x: Number(location.x), y: Number(location.y), z: Number(location.z) };

            if (typeof entity.lookAtLocation === "function") {
                entity.lookAtLocation(point, "Continuous");
                return true;
            }
            if (typeof controller.lookAt === "function") return controller.lookAt(point, "Continuous");
        } catch { /* use the rotation helper fallback */ }

        if (target?.permutation && RotationHelper.lookAtBlock(entity, target)) return true;
        return RotationHelper.lookAtLocation(entity, target?.location ?? target);
    }

    registerVar(VarClass, overrides = {}) {
        const instance = new VarClass(this.entity, this);
        Object.assign(instance, overrides);
        this.vars.set(instance.identifier, instance);
        return instance;
    }

    var(identifier) { return this.vars.get(identifier); }

    get(identifier, fallback = undefined) {
        const v = this.vars.get(identifier);
        return v ? v.value : fallback;
    }

    getValue(VarClassOrId) {
        const id = typeof VarClassOrId === "string"
            ? VarClassOrId
            : (VarClassOrId?.identifier || VarClassOrId);
        const v = this.vars.get(id);
        if (!v) return undefined;
        return v.value;
    }

    has(identifier) { return this.vars.has(identifier); }

    invalidateAll() {
        for (const v of this.vars.values()) v.invalidate();
    }

    tick() {
        for (const v of this.vars.values()) v.onTick();
    }

    remember(key, value) {
        if (typeof key === 'string' && key.startsWith('need_') && value && typeof value === 'object') {
            value = { ...value, at: this.stateComponent?.currentTick ?? 0 };
        }
        this.blackboard.set(key, value);
        return value;
    }

    recall(key, fallback = undefined) {
        if (!this.blackboard.has(key)) return fallback;
        const value = this.blackboard.get(key);
        if (typeof key === 'string' && key.startsWith('need_') && value && typeof value.at === 'number') {
            const now = this.stateComponent?.currentTick ?? 0;
            if (now - value.at > NEED_FLAG_TTL) {
                this.blackboard.delete(key);
                return fallback;
            }
        }
        return value;
    }
    forget(key) { this.blackboard.delete(key); }
}

export function createContext(entity, RootStateClass, options = {}) {
    const context = new EntityContext(entity, options);
    const component = new StateComponent(entity, RootStateClass, context);
    context.stateComponent = component;
    const root = component.createRoot();
    context.brain = root;
    component.start();
    return { context, component, root };
}

export default EntityContext;
