import StateUtils from "../StateUtils.js";
import Abstract from "./Abstract.js";
class Composite extends Abstract {
    // #region Lifecycle
    /**
     * Enters this state and optionally navigates to a specific substate.
     * @param subaddress - The address of the substate to activate, or uses initialState if not provided
     */ enter(subaddress) {
        super.enter();
        // Set initial subaddress if not provided
        subaddress ?? (subaddress = this.definition.initialState?.identifier);
        if (subaddress) this.setSubaddress(subaddress);
    }
    /**
     * Ticks substates while this composite state is active.
     */ activeTick() {
        this.tickSubstates();
        super.activeTick();
    }
    /**
     * Ticks substates while this composite state is inactive.
     */ inactiveTick() {
        if (this.tickSubstatesWhenInactive) this.tickSubstates();
        super.inactiveTick();
    }
    /**
     * Updates all substates, calling activeTick or inactiveTick based on their state.
     */ tickSubstates() {
        for (const state of Object.values(this.substates)) {
            if (this.isActive && state.isActive) state.activeTick();
            else state.inactiveTick();
        }
    }
    /**
     * Exits this state and its current substate if one is active.
     * @param isShutdown - Whether this exit is due to world shutdown
     */ exit(exitType) {
        if (this.currentSubstate) {
            this.currentSubstate.exit(exitType);
            this.currentSubstate = null;
        }
        super.exit(exitType);
    }
    // #endregion
    // #region Substates
    /**
     * Instantiates all substates from the registry.
     */ createSubstates() {
        const registry = this.definition.registry;
        // Initialize state handlers
        const states = {};
        for (const stateClass of registry) {
            const state = new stateClass(this.context, this.absoluteAddress);
            states[stateClass.identifier] = state;
        }
        this.substates = states;
        // Cached list of substates for performance, since the map is fixed after construction
        this.substatesList = Object.values(this.substates);
    }
    /**
     * Transitions to a different substate.
     * @param state - The substate instance to transition to, or null to deactivate all substates
     * @returns True if a transition occurred, false if already in the target state
     */ setSubstate(state, lock = false) {
        // Return if this is locked and not being locked
        if (this.isLocked && !lock) return false;
        this.isLocked = lock;
        if (this.currentSubstate) this.currentSubstate.exit();
        this.currentSubstate = state;
        if (!state) return true;
        // Forward memory queued by the parent (e.g. Routine.pendingEnterMemory) into the child's enter().
        if (this.pendingEnterMemory !== undefined && this.pendingEnterMemory !== null) {
            state.pendingMemory = this.pendingEnterMemory;
            this.pendingEnterMemory = null;
        }
        state.subscribeToSignal("onComplete", () => this.onSubstateComplete(state));
        state.subscribeToSignal("onFailure", () => this.onSubstateFailure(state));
        state.enter();
        return true;
    }
    /**
     * Gets a substate instance by its class or identifier.
     * @param state - The state class or identifier string
     * @returns The substate instance
     */ getSubstate(state) {
        if (typeof state !== "string") state = state.identifier;
        return this.substates[state];
    }
    /**
     * Gets all substate instances.
     * @returns An array of all substate instances
     */ getSubstates() {
        return this.substatesList;
    }
    /**
     * Checks if any currently active substate below this state matches the class.
     * @param stateClass - The class to search for in this state's subtree
     * @returns True if a matching active substate exists, false otherwise
     */ hasActiveSubstateOfType(stateClass) {
        // Only the current substate can ever be active, so walk the active chain directly
        let substate = this.currentSubstate;
        while (substate) {
            if (substate instanceof stateClass && substate.isActive) return true;
            substate = StateUtils.hasCurrentSubstate(substate) ? substate.currentSubstate : null;
        }
        return false;
    }
    /**
     * Handles a signal, first checking this state then propagating to the current substate.
     * @param identifier - The target state identifier
     * @param signal - The signal name
     * @returns True if the signal was handled by this state or a substate
     */ handleSignal(identifier, signal) {
        const handled = super.handleSignal(identifier, signal);
        if (handled) return true;
        if (!this.currentSubstate) return false;
        return this.currentSubstate.handleSignal(identifier, signal);
    }
    /**
     * Gets the address of the deepest active leaf state in the hierarchy.
     * @returns The full address path to the active leaf state, or undefined if no leaf is active
     */ getLeafAddress() {
        let substate = this.currentSubstate;
        while (StateUtils.hasCurrentSubstate(substate)) substate = substate.currentSubstate;
        return substate?.absoluteAddress;
    }
    /**
     * Navigates to a specific state using a slash-separated address path.
     * @param subaddress - The relative address path (e.g., "combat/attack")
     * @param lock - Whether to lock this state from automatic transitions
     * @returns True if the address was successfully set, false if the path is invalid
     */ setSubaddress(subaddress, lock = false) {
        const parts = subaddress.split("/");
        const nextIdentifier = parts[0];
        const nextState = this.substates[nextIdentifier];
        if (!nextState) return false;
        const remainingPath = parts.slice(1).join("/");
        const hasRemainingPath = remainingPath && StateUtils.hasSubstates(nextState);
        // Set the substate and lock this state if requested
        this.setSubstate(nextState, lock);
        // If there's a remaining path, recursively set it
        if (hasRemainingPath) return nextState.setSubaddress(remainingPath, lock);
        return true;
    }
    /**
     * Called when a substate successfully completes its execution.
     * @param state - The completed substate
     */ onSubstateComplete(_state) { }
    /**
     * Unlocks all composite substates below this state.
     */ unlock() {
        this.isLocked = false;
        let substate = this.currentSubstate;
        while (substate) {
            if (StateUtils.hasSubstates(substate)) substate.isLocked = false;
            if (StateUtils.hasCurrentSubstate(substate)) substate = substate.currentSubstate;
            else break;
        }
    }
    /**
     * Creates a new CompositeState instance and initializes all substates.
     * @param context - The entity context
     */ constructor(context, parentAddress) {
        super(context, parentAddress);
        /** The currently active substate, or null if no substate is active */ this.currentSubstate = null;
        /** Indicates whether this state is locked from changing substates */ this.isLocked = false;
        /** Indicates whether to tick inactive substates. Defaults to false. */ this.tickSubstatesWhenInactive = false;
        /** Memory queued for the next substate that is entered */ this.pendingEnterMemory = null;
        /** Cached array form of `substates`, since the map is fixed after construction. */ this.substatesList = [];
        this.createSubstates();
    }
}
/**
 * A state that can contain and manage multiple substates.
 *
 * CompositeState allows hierarchical state organization where one substate
 * is active at a time. It handles substate transitions, signal propagation,
 * and address-based navigation.
 *
 * @template Registry - The registry of substate classes
 */ export { Composite as default };