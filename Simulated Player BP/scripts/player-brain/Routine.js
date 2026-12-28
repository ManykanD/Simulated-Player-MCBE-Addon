import Composite from '../state-skeleton/states/Composite.js';

/**
 * A routine is an ordered list of steps (or nested routines).
 *
 * Sequential (default):
 *   registry = [MoveToStep, DigBlockStep, MoveToStep]
 *   each step's `complete()` advances to the next one, the last one completes the routine.
 *
 * Non sequential (`isSequential: false`):
 *   the routine stays on its first state until that state completes; useful when the
 *   first child is itself a selector.
 */
export class Routine extends Composite {

    /**
     * @param {import('../state-skeleton/EntityContext.js').EntityContext} context
     * @param {string} [parentAddress]
     */
    constructor(context, parentAddress) {
        super(context, parentAddress);
        this._currentRegistryIndex = 0;
        /** Memory forwarded to the next step, drained by `onEnter` / `queueMemory()`. */
        this.pendingMemory = null;
        /** Per-instance override for definition.stepMemory (dynamic goals). */
        this.stepMemory = null;
    }

    /** Step currently running (or undefined). */
    get currentStep() { return this.currentSubstate; }

    /**
     * Attach memory to the step that is entered next.
     * @param {Object} memory
     */
    queueMemory(memory) {
        this.pendingEnterMemory = memory ?? null;
    }

    /**
     * Static memory configured for the step at `index` (definition.stepMemory).
     * @param {number} index
     */
    memoryFor(index) {
        const list = this.stepMemory ?? this.definition.stepMemory;
        if (!Array.isArray(list)) return null;
        return list[index] ?? null;
    }

    /**
     * Forces initialization paths through specified registers or sequential setups.
     */
    onEnter(memory) {
        if (memory) this.pendingEnterMemory = memory;
        this._currentRegistryIndex = 0;

        if (this.currentSubstate) return;
        const registry = this.definition.registry;
        if (registry.length === 0) {
            this.complete();
            return;
        }

        // If a relative path was not specified during structural invocation, force standard sequencing tracks
        const entry = this.definition.initialState ?? registry[0];
        const identifier = typeof entry === 'string' ? entry : entry?.identifier;
        this._currentRegistryIndex = Math.max(0, registry.findIndex((cls) => cls.identifier === identifier));
        this.pendingEnterMemory = this.memoryFor(this._currentRegistryIndex) ?? this.pendingEnterMemory;
        this.setSubaddress(identifier);
    }

    /**
     * Intercepts success patterns from substates and increments linear execution arrays.
     */
    onSubstateComplete(state) {
        // Subclasses often override `definition` without repeating isSequential.
        const sequential = this.definition.isSequential ?? true;
        if (!sequential) {
            this.complete();
            return;
        }

        const registry = this.definition.registry;
        const nextIndex = this._currentRegistryIndex + 1;

        if (nextIndex < registry.length) {
            const nextClass = registry[nextIndex];
            this._currentRegistryIndex = nextIndex;
            this.pendingEnterMemory = this.memoryFor(nextIndex);
            this.setSubaddress(nextClass.identifier);
        } else if (this.definition.loop) {
            this._currentRegistryIndex = 0;
            this.pendingEnterMemory = this.memoryFor(0);
            this.setSubaddress(registry[0].identifier);
        } else {
            this.complete();
        }
    }

    /**
     * Forces bubble errors to the parent scope when localized leaf states completely fail execution requirements.
     */
    onSubstateFailure(state) {
        this.broadcastSignal('onFailure');
    }

    /**
     * Concludes the pipeline process.
     */
    complete() {
        if (!this.isActive) return;
        this.broadcastSignal('onComplete');
    }
}


/** Default layout. Subclasses replace this with their own definition object. */
Routine.definition = {
    identifier: 'generic_routine',
    initialState: null,
    registry: [],
    isSequential: true, // Automatically advance to the next element in the registry array
    /** Loop back to the first step instead of completing when the last step finishes. */
    loop: false,
    /**
     * Optional per-step memory, by registry index:
     *   stepMemory: [{ ticks: 20 }, { target: 'wander_target' }, null]
     * Use blackboard keys (`{ target: 'key' }`) for values that change every run.
     */
    stepMemory: [],
};

export default Routine;
