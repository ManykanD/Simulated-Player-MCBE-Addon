import Abstract from '../state-skeleton/states/Abstract.js';

/**
 * A single atomic action (a leaf of the tree): walk somewhere, dig a block,
 * craft an item, wait, attack, eat...
 *
 * A step is responsible for calling exactly one of
 *  - `this.complete()` when the action succeeded
 *  - `this.fail()` when it cannot succeed (the parent routine aborts)
 *
 * AI Players' leaf semantics preserved:
 *  - memory survives between activations via the entity dynamic-property
 *    store: `createMemory()` on exit, `onEnter(memory)` -> `restoreMemory()`
 *    on the next entry
 *  - `timeoutDuration` broadcasts "onFailure" once when exceeded, exactly like
 *    Abstract.activeTick; 0 disables it
 *
 * `timeoutDuration` is a safety net in ticks; 0 disables it.
 */
export class Step extends Abstract {

    /**
     * @param {import('../state-skeleton/EntityContext.js').EntityContext} context
     * @param {string} [parentAddress]
     */
    constructor(context, parentAddress) {
        super(context, parentAddress);
        this.timeoutDuration = this.definition.timeoutDuration ?? 0;
        this.stepMemoryData = null;
        /** Set when complete()/fail() was called, so a step can't finish twice. */
        this.isFinished = false;
    }

    /* ------------------------------------------------------------------ *
     *  Handy accessors
     * ------------------------------------------------------------------ */

    /** The entity this step acts on (usually a SimulatedPlayer). */
    get entity() { return this.context.entity; }
    /** The brain that owns this step. */
    get brain() { return this.context.brain; }
    /** Cached context reading, e.g. `this.read('light_level')`. */
    read(identifier, fallback) { return this.context.get(identifier, fallback); }
    /** Current game tick. */
    get now() { return this.context.stateComponent?.currentTick ?? 0; }
    /** Ticks spent in the current activation. */
    get elapsed() { return this.activeTicks; }

    /**
     * Internal entry gate. Sets operational runtime values.
     */
    onEnter(memory) {
        this.isFinished = false;
        if (memory) {
            this.stepMemoryData = memory;
            this.restoreStateMemory(memory);
        }
    }

    /**
     * Evaluates ticks and updates internal tick footprints.
     */
    onActiveTick() {
        if (!this.context?.entity?.isValid) {
            this.fail();
        }
    }

    /**
     * Safely triggers successful evaluation cycles and bubbles the response up the tree.
     */
    complete() {
        if (!this.isActive || this.isFinished) return;
        this.isFinished = true;
        this.broadcastSignal('onComplete');
    }

    /**
     * Forces immediate execution failure signals across the runtime architecture.
     */
    fail() {
        if (!this.isActive || this.isFinished) return;
        this.isFinished = true;
        try {
            this.context?.brain?.noteFailure?.(this.identifier, this.reason ?? null);
        } catch { /* diagnostics only */ }
        this.broadcastSignal('onFailure');
    }

    /**
     * Compiles dynamic runtime mutations to be cached on the host target.
     * AI Players convention: subclasses override this to persist their fields.
     */
    createMemory() {
        return this.stepMemoryData || undefined;
    }

    /**
     * Default loop interface to map dynamic payload dumps straight back to instance contexts.
     * @param {Object} memory Data payloads parsed from JSON structures.
     */
    restoreStateMemory(memory) {
        if (typeof memory === 'object' && memory !== null) {
            this.stepMemoryData = { ...memory };
        }
    }

    /**
     * Store something for the next activation of this same step.
     * @param {Object} patch
     */
    remember(patch) {
        this.stepMemoryData = { ...(this.stepMemoryData ?? {}), ...patch };
        return this.stepMemoryData;
    }

    /**
     * Cleanup pipeline executing during destructive lifecycle modifications.
     */
    onExit(exitType) {
        this.stepMemoryData = null;
        this.isFinished = false;
    }
}


/** Default layout. Subclasses replace this with their own definition object. */
Step.definition = {
    identifier: 'generic_step',
    timeoutDuration: 0,
};

export default Step;
