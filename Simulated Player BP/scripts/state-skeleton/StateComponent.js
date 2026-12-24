import { system } from '@minecraft/server';
import { ExitType } from './Types.js';
import StateUtils from './StateUtils.js';
import AbstractMobComponent from '../mob-components/AbstractMobComponent.js';

/**
 * Drives one state tree for one entity (one brain per mob/ player).
 *
 * Responsibilities:
 *  - own the state registry (address -> instance) so signals can be targeted
 *  - process the root state once per game tick through AbstractMobComponent
 *  - hand out the `isEnterBlocked` guard that stops onEnter -> enter -> onEnter recursion
 *  - queue re-entrant `enter()` calls instead of silently dropping them (see Abstract.enter)
 */
export class StateComponent extends AbstractMobComponent {
    /**
     * @param {import('@minecraft/server').Entity} entity
     * @param {new (context: any, parentAddress?: string) => any} RootStateClass
     * @param {import('./EntityContext.js').EntityContext} context
     */
    constructor(entity, RootStateClass, context) {
        // AI Players' StateComponent ticks once per game tick through
        // AbstractMobComponent (processInterval = 1).
        super(entity, 1);
        this.entity = entity;
        this.RootStateClass = RootStateClass;
        this.context = context;
        /** @type {Map<string, any>} absoluteAddress -> state instance */
        this.states = new Map();
        /** Absolute address of the state that most recently entered */
        this.currentAddress = null;
        /** Guard: true while a state is inside its own enter() call */
        this.isEnterBlocked = false;
        this.enterDepth = 0;
        this.maxEnterDepth = 64;
        /** @type {any[]} states whose enter() was requested from inside another enter() */
        this.deferredEnters = [];
        /** @type {any} the root state instance */
        this.root = null;
        this.isRunning = false;
        /** @type {string[]} recent address trail, handy for debugging */
        this.history = [];
    }

    /** Instantiate the root state (it registers itself in the constructor). */
    createRoot() {
        this.root = new this.RootStateClass(this.context, undefined);
        return this.root;
    }

    /** Called by every Abstract constructor. */
    registerState(state) {
        this.states.set(state.absoluteAddress, state);
    }

    /**
     * First state that matches this class or identifier.
     * @param {any} StateClassOrIdentifier state class, or an identifier string
     * @param {boolean} [activeOnly] only return it while it is running
     * @returns {any|null}
     */
    findFirst(StateClassOrIdentifier, activeOnly = false) {
        const identifier = typeof StateClassOrIdentifier === 'string'
            ? StateClassOrIdentifier
            : (StateClassOrIdentifier?.definition?.identifier ?? StateClassOrIdentifier?.identifier);
        if (!identifier) return null;
        for (const state of this.states.values()) {
            if (state.identifier !== identifier) continue;
            if (activeOnly && !state.isActive) continue;
            return state;
        }
        return null;
    }

    /**
     * All states matching a state class or identifier, matching AI Players'
     * StateComponent.findAll() contract.
     * @param {any} StateClassOrIdentifier
     * @param {boolean} [activeOnly]
     * @returns {any[]}
     */
    findAll(StateClassOrIdentifier, activeOnly = false) {
        const identifier = typeof StateClassOrIdentifier === 'string'
            ? StateClassOrIdentifier
            : (StateClassOrIdentifier?.definition?.identifier ?? StateClassOrIdentifier?.identifier);
        if (!identifier) return [];
        const matches = [...this.states.values()].filter(state => state.identifier === identifier);
        return activeOnly ? matches.filter(state => state.isActive) : matches;
    }

    /**
     * True when the state with this identifier is currently running.
     * Accepts a state class (its static definition names it) or a plain identifier.
     * Routines and procedures use it to stay out of each other's way, e.g. the
     * pickup routine stands down while a mining procedure is running.
     */
    hasActiveState(StateClassOrIdentifier) {
        const identifier = typeof StateClassOrIdentifier === 'string'
            ? StateClassOrIdentifier
            : (StateClassOrIdentifier?.definition?.identifier ?? StateClassOrIdentifier?.identifier);
        if (!identifier) return false;
        for (const state of this.states.values()) {
            if (state.identifier === identifier) return Boolean(state.isActive);
        }
        return false;
    }

    /** Look a state up by its absolute address, e.g. "player_brain/idle_procedure/idle_routine". */
    getState(address) {
        return this.states.get(address);
    }

    allStates() {
        return [...this.states.values()];
    }

    /** Enter the root state and start ticking. */
    start() {
        if (!this.root) throw new Error('StateComponent.start(): no root state created.');
        if (this.isRunning) return;
        this.isRunning = true;
        this.root.enter();
    }

    /**
     * One game tick, matching AI Players' StateComponent.process().
     * This is the only tick path: AbstractMobComponent's processInterval loop
     * calls it once per game tick, like AI Players' StateComponent.
     */
    process() {
        if (!this.isRunning || !this.root) return;
        this.isEnterBlocked = false;
        this.enterDepth = 0;
        this.context.tick();
        this.root.activeTick();
    }

    /** Stop the tree and let every state run its exit path. */

    /**
     * True when there is air above the player, so a jump won't put them in a block.
     * AI Players put this on BigBrainComponent; Simulated Player puts it here.
     */
    isAllowedToJump() {
        try {
            const entity = this.entity;
            if (!entity?.isValid) return false;
            const loc = entity.location;
            const above = {
                x: Math.floor(loc.x),
                y: Math.floor(loc.y) + 2,
                z: Math.floor(loc.z)
            };
            const block = entity.dimension.getBlock(above);
            return block?.isAir === true;
        } catch {
            return false;
        }
    }

    stop(exitType = ExitType.Shutdown) {
        if (!this.isRunning) return;
        this.isRunning = false;
        this.deferredEnters.length = 0;
        try {
            this.root?.exit(exitType);
        } catch (err) {
            console.warn(`[StateComponent] exit failed: ${err}`);
        }
    }

    /* ------------------------------------------------------------------ *
     *  Abstract.enter() interop
     * ------------------------------------------------------------------ */

    /** Called by Abstract.enter() right before onEnter(). */
    onStateChange(address) {
        this.currentAddress = address;
        this.history.push(address);
        if (this.history.length > 16) this.history.shift();
    }

    /** Called by Abstract.enter() right after onEnter() returned. */
    onStateEntered() {
        this.isEnterBlocked = false;
    }

    /** Called by Abstract.enter() when it is re-entered from inside another onEnter(). */
    deferEnter(state) {
        if (!this.deferredEnters.includes(state)) this.deferredEnters.push(state);
    }

    /** Run queued enters once the current enter() stack has unwound. */
    flushDeferredEnters() {
        const seen = new Set();
        let guard = 0;
        while (this.deferredEnters.length > 0) {
            if (this.isEnterBlocked) return;
            if (guard++ > 32) {
                this.deferredEnters.length = 0;
                return;
            }
            const state = this.deferredEnters.shift();
            if (!state || state.isActive) continue;
            if (seen.has(state)) continue;
            seen.add(state);
            if (state.context?.entity && state.context.entity.isValid === false) continue;
            state.enter();
        }
    }

    /* ------------------------------------------------------------------ *
     *  Debug helpers
     * ------------------------------------------------------------------ */

    /** Absolute address of the deepest active state. */
    getActiveAddress() {
        return this.root?.getLeafAddress?.() ?? null;
    }

    /** Mermaid flowchart of the whole tree (only active states are highlighted). */
    getDiagram() {
        return this.root ? StateUtils.generateMermaidDiagram(this.root) : '';
    }

    /** Short human readable path, e.g. "wander_procedure > wander_routine > move_to_step". */
    describeActivePath() {
        const path = [];
        let state = this.root;
        while (state) {
            path.push(state.identifier);
            state = StateUtils.hasCurrentSubstate(state) ? state.currentSubstate : null;
        }
        return path.join(' > ');
    }

    /** Current game tick, so callers don't need to import system themselves. */
    get currentTick() {
        return system.currentTick;
    }
}

export default StateComponent;
