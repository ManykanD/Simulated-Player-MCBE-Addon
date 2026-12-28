import Composite from '../state-skeleton/states/Composite.js';

/**
 * A procedure is a high level goal ("wander", "gather wood", "flee") that owns a
 * routine (or a small tree of routines).
 *
 * Semantics match AI Players' procedures:
 *  - substate transitions are driven by the procedure itself (`setSubstate`),
 *    not auto-advanced
 *  - memory serialised by `createMemory()` is persisted to the entity's
 *    dynamic-property store and re-delivered as `onEnter(memory)` on the next
 *    activation, so a hunt interrupted by dinner resumes where it left off
 *
 * The brain is a utility selector: every tick it asks each procedure for a score.
 * Returning `null` means "not applicable right now", a number is the utility.
 * Disabled procedures (see ToggleManager) always return null.
 *
 * Subclasses normally only implement `score()` and, optionally, `preconditions()`.
 */
export class Procedure extends Composite {

    /**
     * @param {import('../state-skeleton/EntityContext.js').EntityContext} context
     * @param {string} [parentAddress]
     */
    constructor(context, parentAddress) {
        super(context, parentAddress);
        /** Tick at which this procedure last failed, used for failure cooldowns. */
        this.lastFailureTick = -Infinity;
        /** Optional state handed to the routine when it (re)starts. */
        this.entryMemory = null;
        /** Consecutive failures with no success in between: drives the back-off. */
        this.failureStreak = 0;
    }

    /** Instance accessor to fetch the unique execution priority weight of this procedure. */
    get priority() {
        return this.definition.priority ?? 0;
    }

    /** True unless a ToggleManager explicitly disabled this procedure. */
    get isEnabled() {
        const toggles = this.context.brain?.toggles;
        return toggles ? toggles.isEnabled(this.identifier) : true;
    }

    /** Cached context reading helper: `this.read('threat_count')`. */
    read(identifier, fallback) { return this.context.get(identifier, fallback); }

    /** Current game tick. */
    get now() { return this.context.stateComponent?.currentTick ?? 0; }

    /**
     * Utility score for this procedure.
     * `null` = not applicable, number = how much the bot wants to do this.
     * The base implementation gates on toggles + preconditions and delegates to `score()`.
     */
    computeScore() {
        if (!this.isEnabled) return null;
        // After a failure, stay out of the pool for `failureCooldown` ticks so the
        // selector does not pick (and immediately re-fail) the same procedure.
        // Repeated failures back off exponentially (x2 each time, capped at x8) so a
        // procedure that keeps failing cannot hog the bot; one success resets it.
        // A procedure with no cooldown of its own only starts backing off after a
        // second consecutive failure.
        const base = this.definition.failureCooldown ?? (this.failureStreak >= 2 ? 100 : 0);
        const factor = Math.min(8, 2 ** Math.max(0, this.failureStreak - 1));
        const cooldown = base * factor;
        if (cooldown > 0 && this.now - this.lastFailureTick < cooldown) return null;
        if (!this.preconditions()) return null;
        const value = this.score();
        return typeof value === 'number' && Number.isFinite(value) ? value : null;
    }

    /** Cheap yes/no gate evaluated before `score()`. Override for early exits. */
    preconditions() {
        return true;
    }

    /** Override: utility value of this procedure when it is applicable. */
    score() {
        return 0;
    }

    /**
     * AI Players convention: `onEnter(memory)` receives previously persisted
     * memory; subclasses implement `restoreMemory(memory)`. The base stores
     * the data on `this.lastMemory` so subclasses can read it there.
     */
    restoreMemory(memory) {
        this.lastMemory = memory;
    }

    /**
     * Intercepts procedure entry. If a procedure specifies an explicit
     * `initialState`, it forces down-tree subaddress synchronization.
     */
    onEnter(memory) {
        if (memory) this.restoreMemory(memory);
        if (this.currentSubstate) return;

        const entry = this.definition.initialState ?? this.definition.registry[0];
        const identifier = typeof entry === 'string' ? entry : entry?.identifier;
        if (identifier) this.setSubaddress(identifier);
    }

    /** Restart the routine from its first state. */
    restartRoutine(memory = this.entryMemory) {
        this.entryMemory = memory;
        const entry = this.definition.initialState ?? this.definition.registry[0];
        const identifier = typeof entry === 'string' ? entry : entry?.identifier;
        if (identifier) this.setSubaddress(identifier);
        else this.complete();
    }

    /**
     * Bubbles failure signatures from deep leaf positions up to
     * high-level evaluation nodes for path re-selection or priority drops.
     */
    onSubstateFailure(state) {
        this.lastFailureTick = this.now;
        this.failureStreak++;
        this.context.brain?.onProcedureFailure?.(this, state);
        this.broadcastSignal('onFailure');
    }

    /**
     * AI Players default: a completed substate does NOT auto-complete the
     * procedure — the procedure itself decides (see adapted procedures calling
     * `this.complete()` / `setSubstate(...)`). Looped procedures restart.
     */
    onSubstateComplete(state) {
        if (this.definition.loop) {
            this.restartRoutine();
            return;
        }
        // Stay put; subclasses override for real transitions.
    }

    /** Formally concludes operations on this macro path. */
    complete() {
        if (!this.isActive) return;
        this.failureStreak = 0;
        this.broadcastSignal('onComplete');
    }
}


/** Default layout. Subclasses replace this with their own definition object. */
Procedure.definition = {
    identifier: 'generic_procedure',
    priority: 0,
    registry: [],
    initialState: null,
    /** When true the routine restarts instead of completing the procedure. */
    loop: false,
};

export default Procedure;
