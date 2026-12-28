// ToggleManager.js — per-routine on/off switches for one brain.
//
// RootState asks this manager whether a routine is allowed before it can be
// selected, so switching a routine off takes it out of the running immediately.
// The choices are written to a dynamic property on the bot, which means they
// survive a world reload and apply to that bot only.
const STORE_KEY = 'spb:brain:toggles';

/** "routine:equip_armor" -> "Equip armor" */
const label = (identifier) => {
    const short = String(identifier).replace(/^routine:/, '').replace(/_/g, ' ');
    return short.charAt(0).toUpperCase() + short.slice(1);
};

export class ToggleManager {
    /**
     * @param {import('./PlayerBrainComponent.js').PlayerBrainComponent} brain
     * @param {Array<{identifier: string}>} registry Routine classes, in selection order.
     */
    constructor(brain, registry = []) {
        this.brain = brain;
        this.registry = registry;
        /** Identifiers switched off by the player. */
        this.disabled = new Set();
        /** Identifiers the player changed by hand (shown as "manual" in the menu). */
        this.manualOverrides = new Set();
    }

    /** Every routine identifier, in the order the selector considers them. */
    identifiers() {
        return this.registry.map((RoutineClass) => RoutineClass.identifier ?? RoutineClass.name);
    }

    /**
     * Menu rows: one per routine.
     * @returns {Array<{identifier: string, label: string, enabled: boolean, manual: boolean}>}
     */
    list() {
        return this.identifiers().map((identifier) => ({
            identifier,
            label: label(identifier),
            enabled: this.isEnabled(identifier),
            manual: this.manualOverrides.has(identifier),
        }));
    }

    /** True unless the player switched this routine off. */
    isEnabled(identifier) {
        return !this.disabled.has(identifier);
    }

    /**
     * Switch a routine on or off.
     * @param {string} identifier
     * @param {boolean} enabled
     * @param {boolean} [manual=true] Marks it as a hand-made choice.
     */
    set(identifier, enabled, manual = true) {
        if (enabled) this.disabled.delete(identifier);
        else this.disabled.add(identifier);
        if (manual) this.manualOverrides.add(identifier);
        return this;
    }

    /** Flip a routine; returns the new state. */
    toggle(identifier) {
        const next = !this.isEnabled(identifier);
        this.set(identifier, next, true);
        return next;
    }

    /** Switch everything back on. */
    clear() {
        this.disabled.clear();
        this.manualOverrides.clear();
        return this;
    }

    /** Copy the enabled set, for callers that want to reason about it. */
    snapshot() {
        return { disabled: [...this.disabled], manual: [...this.manualOverrides] };
    }

    /* ------------------------------------------------------------------ *
     *  Persistence (best effort: a bot without dynamic properties still runs)
     * ------------------------------------------------------------------ */

    /** Read the saved switches off the bot. */
    load() {
        try {
            const raw = this.brain?.context?.entity?.getDynamicProperty(STORE_KEY);
            if (typeof raw !== 'string' || raw.length === 0) return this;
            const data = JSON.parse(raw);
            this.disabled = new Set(Array.isArray(data.disabled) ? data.disabled : []);
            this.manualOverrides = new Set(Array.isArray(data.manual) ? data.manual : []);
        } catch { /* first run, or a bot that cannot store data */ }
        return this;
    }

    /** Write the switches back to the bot. */
    save() {
        try {
            this.brain?.context?.entity?.setDynamicProperty(STORE_KEY, JSON.stringify(this.snapshot()));
        } catch { /* not storable: keep the in-memory state */ }
        return this;
    }
}

export default ToggleManager;
