import { ExitType } from "../Types.js";

/** Event identifiers that already failed once, so we only pay the exception cost once. */
const unsupportedEvents = new Set();

class Abstract {
    /** Set to false to skip all entity-event side effects (default for players). */
    static emitEntityEvents = true;
    /** Instance accessor for the state definition */ get definition() {
        return this.constructor.definition;
    }
    /** Static accessor for the state identifier */ static get identifier() {
        return this.definition.identifier;
    }
    /** Instance accessor for the state identifier */ get identifier() {
        return this.definition.identifier;
    }
    // #endregion
    // #region Lifecycle
    /**
     * Called when the state becomes active.
     * @remark Override onEnter() instead when implementing a specific state
     */ enter() {
        if (!this.context.entity.isValid) return;
        const stateComponent = this.context.stateComponent;

        // Nested enters are normal (a parent's onEnter() calls setSubstate(), which
        // enters the child). Only a runaway chain is refused.
        if (stateComponent.enterDepth >= stateComponent.maxEnterDepth) {
            console.warn(`[StateSkeleton] enter depth exceeded at ${this.absoluteAddress}`);
            this.isActive = false;
            return;
        }
        stateComponent.enterDepth++;
        try {
            this.activeTicks = 0;
            this.isActive = true;
            this.timeoutTriggered = false;
            this.triggerEvent("enter");
            stateComponent.onStateChange(this.absoluteAddress);
            const data = this.pendingMemory ?? this.readMemoryFromStore();
            this.pendingMemory = null;
            this.onEnter(data);
        } finally {
            stateComponent.enterDepth--;
            stateComponent.onStateEntered();
        }
    }
    /**
     * Called every tick while this state is active.
     * @remark Override onActiveTick() instead when implementing a specific state
     */ activeTick() {
        this.activeTicks++;
        if (this.timeoutDuration > 0 && !this.timeoutTriggered && this.activeTicks > this.timeoutDuration) {
            this.timeoutTriggered = true;
            this.broadcastSignal("onFailure");
        }
        this.onActiveTick();
    }
    /**
     * Called every tick while this state is inactive.
     * @remark Override onInactiveTick() instead when implementing a specific state
     */ inactiveTick() {
        this.inactiveTicks++;
        this.onInactiveTick();
    }
    /**
     * Called when the state becomes inactive.
     * @remark Override onExit() instead when implementing a specific state
     * @param isShutdown - Whether this exit is due to world shutdown
     */ exit(exitType = ExitType.Standard) {
        const data = this.createMemory();
        if (data && exitType !== ExitType.Remove) this.writeMemoryToStore(data);
        this.onExit(exitType);
        this.inactiveTicks = 0;
        this.isActive = false;
        this.signals = {};
        if (exitType === ExitType.Standard) this.triggerEvent("exit");
    }
    /**
     * Override to handle state entry with deserialized data.
     * @param _memory - Previously serialized state memory, if any
     */ onEnter(_memory) { }
    /**
     * Override to handle state exit.
     * @param _exitType - The type of exit being performed
     */ onExit(_exitType) { }
    /**
     * Override to handle active tick updates.
     */ onActiveTick() { }
    /**
     * Override to handle inactive tick updates.
     */ onInactiveTick() { }
    // #endregion
    // #region Signals
    /**
     * Broadcasts a signal to all subscribers.
     * @param signalName - The name of the signal to broadcast
     */ broadcastSignal(signalName) {
        const subscriptions = this.signals[signalName] ?? [];
        for (const callback of subscriptions) callback();
    }
    /**
     * Subscribes a callback to a signal.
     * @param signalName - The name of the signal to subscribe to
     * @param callback - The function to call when the signal is broadcast
     */ subscribeToSignal(signalName, callback) {
        var _this_signals, _signalName;
        (_this_signals = this.signals)[_signalName = signalName] ?? (_this_signals[_signalName] = []);
        this.signals[signalName].push(callback);
    }
    async waitForSignal(signalName) {
        return new Promise((resolve) => {
            const callback = () => {
                resolve();
            };
            this.subscribeToSignal(signalName, callback);
        });
    }
    /**
     * Handles a signal targeted at a specific state identifier.
     * @param identifier - The target state identifier
     * @param signal - The signal name to broadcast
     * @returns True if this state handled the signal, false otherwise
     */ handleSignal(identifier, signal) {
        // If this state matches the target, trigger the signal
        if (this.identifier === identifier) {
            this.broadcastSignal(signal);
            return true;
        }
        return false;
    }
    // #endregion
    // #region Utils
    /**
     * Triggers an entity event corresponding to this state and operation.
     * @param operation - The type of event (enter, exit, signal)
     * @param data - Optional data to append to the event name
     * @returns True if the event was successfully triggered, false if the event doesn't exist
     */ triggerEvent(operation, data) {
        if (!Abstract.emitEntityEvents) return false;
        let event = `${this.identifier}.${operation}`;
        if (data) event += `.${data}`;
        if (unsupportedEvents.has(event)) return false;
        try {
            const entity = this.context.entity;
            if (!entity.isValid) return false;
            // A player entity has no custom events, so firing one throws.
            if (entity.typeId !== 'minecraft:player') entity.triggerEvent(event);
            return true;
        } catch (e) {
            // Players / SimulatedPlayers have no entity-JSON events: remember it and move on.
            unsupportedEvents.add(event);
            return false;
        }
    }
    /**
     * Optionally computes a score for this state.
     * @returns The score
     */ computeScore() {
        return null;
    }
    /**
     * Checks if this state is an instance of the given class.
     * @param stateClass - The class to check against
     * @returns True if this state is an instance of the class, false otherwise
     */ is(stateClass) {
        return this instanceof stateClass;
    }
    // #endregion
    // #region Serialization
    /**
     * Gets the dynamic property key for storing serialized state data.
     * @returns The property key unique to this state's address
     */ get storeKey() {
        return `state_skeleton:${this.absoluteAddress}`;
    }
    /**
     * Override to provide data that should be persisted when exiting this state.
     * @returns An object containing data to serialize, or undefined for no persistence
     */ createMemory() {
        return undefined;
    }
    /**
     * Writes memory to entity dynamic properties.
     * @param memory - The data to persist
     */ writeMemoryToStore(memory) {
        const entity = this.context.entity;
        if (!entity?.isValid) return;
        try {
            entity.setDynamicProperty(this.storeKey, JSON.stringify(memory));
        } catch (e) {
            // Entity unloaded / property quota reached: persistence is best-effort.
            console.warn(`[StateSkeleton] could not persist ${this.storeKey}: ${e}`);
        }
    }
    /**
     * Reads and deserializes previously stored memory data.
     * @returns The deserialized data object, or undefined if none exists
     */ readMemoryFromStore() {
        const entity = this.context.entity;
        if (!entity?.isValid) return;
        try {
            const value = entity.getDynamicProperty(this.storeKey);
            if (typeof value !== "string") return;
            return JSON.parse(value);
        } catch {
            return undefined;
        }
    }
    /**
     * Checks if this state has any stored memory.
     * @returns True if memory exists, false otherwise
     */ hasMemory() {
        try {
            return this.context.entity.getDynamicPropertyIds().includes(this.storeKey);
        } catch {
            return false;
        }
    }
    /**
     * Creates a new state instance.
     * @param context - The entity context
     * @param parentAddress - The parent state's address
     */ constructor(context, parentAddress) {
        // #endregion
        // #region Initialization
        /** Whether this state is currently active */ this.isActive = false;
        /** Number of ticks since this state last became active */ this.activeTicks = 0;
        /** Number of ticks since this state last became inactive */ this.inactiveTicks = Infinity;
        /** Timeout in ticks. 0 = disabled. If activeTicks exceeds this, broadcasts onFailure once. */ this.timeoutDuration = 0;
        /** Whether the timeout signal has already been broadcast this activation */ this.timeoutTriggered = false;
        /** Memory injected by a parent composite for this activation (takes precedence over the store) */ this.pendingMemory = null;
        /** Map of signal names to their callback subscriptions */ this.signals = {};
        this.context = context;
        this.absoluteAddress = parentAddress ? `${parentAddress}/${this.identifier}` : this.identifier;
        this.context.stateComponent.registerState(this);
    }
}
/**
 * Abstract base class for all states in a hierarchical state machine.
 *
 * AbstractState provides the core functionality for state lifecycle management,
 * signal handling, serialization, and entity event triggering.
 *
 * @template Definition - The state definition type
 * @template Signals - Union type of valid signal names for this state
 */ export { Abstract as default };