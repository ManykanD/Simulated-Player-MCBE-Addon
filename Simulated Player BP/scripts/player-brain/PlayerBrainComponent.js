import { system, world } from '@minecraft/server';
import { ExitType } from '../state-skeleton/Types.js';
import { StateComponent } from '../state-skeleton/StateComponent.js';
import StateUtils from '../state-skeleton/StateUtils.js';
import { RootState } from './RootState.js';
import { BrainContext } from './context/BrainContext.js';
import { ToggleManager } from './ToggleManager.js';
import FeatureCache from '../feature-cache/FeatureCache.js';
import FeatureScanner from '../feature-cache/FeatureScanner.js';
import FeatureReacherEmitterComponent from '../feature-cache/feature-reacher/FeatureReacherEmitterComponent.js';
import { TaskManager } from '../systems/TaskManager.js';

/**
 * The brain. Same job as AI Players' BigBrainComponent.
 *
 * There is no facade in front of it. This owns RootState, the readings, the
 * routine switches and the pause flag, and it ticks RootState directly.
 * RootState is a utility selector over the routines. That is the whole AI.
 *
 * AI Players uses a hierarchical state machine with utility selection, not a
 * behavior tree. A behavior tree ticks a fixed tree of tasks. This scores
 * every routine each tick and runs the highest. That is why it can leave a
 * routine the moment something more important scores higher.
 */
export class PlayerBrainComponent extends StateComponent {
    static get routineRegistry() {
        return RootState.definition.registry ?? [];
    }

    static _brains = new Set();
    static _tickerId = null;
    static _phaseCounter = 0;

    static _register(brain) {
        if (brain._tickPhase === undefined) brain._tickPhase = PlayerBrainComponent._phaseCounter++;
        PlayerBrainComponent._brains.add(brain);
        if (PlayerBrainComponent._tickerId !== null) return;
        PlayerBrainComponent._tickerId = system.runInterval(() => {
            for (const entry of [...PlayerBrainComponent._brains]) {
                if (!entry?._dead) entry._preProcess();
            }
        }, 1);
    }

    static _unregister(brain) {
        PlayerBrainComponent._brains.delete(brain);
    }

    constructor(entity, options = {}) {
        // `entity` is the native engine object supplied by MobComponentManager.
        // The application-level ArtificialPlayer wrapper is a separate controller.
        const controller = options.controller ?? null;
        if (!entity?.isValid) throw new Error('PlayerBrainComponent: native entity is not valid.');
        if (controller?.entity && controller.entity !== entity) {
            throw new Error('PlayerBrainComponent: controller.entity does not match the native entity.');
        }

        const context = options.context ?? new BrainContext(entity, null);
        super(entity, RootState, context);
        if (this.context.entity !== entity || this.entity !== entity) {
            throw new Error('PlayerBrainComponent: context must hold the exact native entity instance.');
        }

        this.controller = controller;
        this.isPaused = options.startPaused === true;
        this.debugOverlay = false;
        this.lastError = null;
        this.lastFailure = null;
        this.ticks = 0;
        this._overlayAt = 0;

        // Match AI Players' BigBrainComponent event listener contract.
        this.entityDieListeners = new Set();
        this.playerBreakBlockListeners = new Set();
        this.playerEmoteListeners = new Set();
        this._eventUnsubscribers = [];
        this._subscribeAfterEvent('entityDie', event => this.onEntityDie(event));
        this._subscribeAfterEvent('playerBreakBlock', event => this.onPlayerBreakBlock(event));
        this._subscribeAfterEvent('playerEmote', event => this.onPlayerEmote(event));

        this.taskManager = new TaskManager();
        this.toggles = new ToggleManager(this, PlayerBrainComponent.routineRegistry);
        this.context.controller = this.controller;
        this.context.owner = options.owner ?? null;
        this.context.brain = this;
        this.context.taskManager = this.taskManager;
        this.context.stateComponent = this;

        FeatureCache.ensureInit();
        this.featureScanner = new FeatureScanner(entity);
        this.toggles.load();

        this.createRoot();
        // SimulatedPlayers cannot spawn AIP's custom feature_reacher entities,
        // so use the adapted emitter that scans the same nearby feature types.
        this.featureReacherEmitter = new FeatureReacherEmitterComponent(entity);
        this.start();

        // Share one game-tick loop for every brain to avoid one timer per bot.
        PlayerBrainComponent._register(this);
    }

    _subscribeAfterEvent(eventName, callback) {
        try {
            const signal = world.afterEvents?.[eventName];
            if (typeof signal?.subscribe !== 'function') return;
            signal.subscribe(callback);
            this._eventUnsubscribers.push(() => {
                try { signal.unsubscribe(callback); } catch {}
            });
        } catch {}
    }

    subscribeToPlayerBreakBlock(callback) { if (callback) this.playerBreakBlockListeners.add(callback); }
    unsubscribeFromPlayerBreakBlock(callback) { this.playerBreakBlockListeners.delete(callback); }
    subscribeToEntityDie(callback) { if (callback) this.entityDieListeners.add(callback); }
    unsubscribeFromEntityDie(callback) { this.entityDieListeners.delete(callback); }
    subscribeToPlayerEmote(callback) { if (callback) this.playerEmoteListeners.add(callback); }
    unsubscribeFromPlayerEmote(callback) { this.playerEmoteListeners.delete(callback); }

    onPlayerBreakBlock(event) {
        for (const listener of this.playerBreakBlockListeners) {
            try { listener(event); } catch (error) { console.warn(`[BigBrainComponent] playerBreakBlock listener: ${error}`); }
        }
    }
    onEntityDie(event) {
        for (const listener of this.entityDieListeners) {
            try { listener(event); } catch (error) { console.warn(`[BigBrainComponent] entityDie listener: ${error}`); }
        }
    }
    onPlayerEmote(event) {
        for (const listener of this.playerEmoteListeners) {
            try { listener(event); } catch (error) { console.warn(`[BigBrainComponent] playerEmote listener: ${error}`); }
        }
    }

    /** Port of AI Players' recovery helper, using the nearest-player context var. */
    tryTeleportToNearestPlayer() {
        const nearestPlayer = this.context?.getValue?.('nearest_player');
        const target = nearestPlayer?.entity;
        if (!target?.location || !this.entity?.isValid) return false;
        try {
            this.entity.teleport(target.location, { dimension: target.dimension });
            return true;
        } catch {
            try { this.entity.teleport(target.location); return true; } catch { return false; }
        }
    }

    /** AI Players' preProcess: think once for the shared brain tick. */
    _preProcess() {
        if (this._dead) return;
        try {
            if (this.entity?.isValid) this.process();
        } catch (error) {
            console.warn(`[PlayerBrainComponent] ${error}`);
        }
    }

    process() {
        if (!this.isRunning || !this.root || !this.entity?.isValid || this.isPaused) return;
        // Reset re-entrant state guards before advancing the tree.
        this.isEnterBlocked = false;
        this.enterDepth = 0;
        this.featureScanner?.tick();
        this.context?.tick?.();
        this.updateSwimming();
        // Routine scores are the costly part of a brain tick. With many bots,
        // recompute them less often but keep the active state ticking each tick.
        const brainCount = PlayerBrainComponent._brains.size;
        this.scoreStride = brainCount > 8 ? 3 : brainCount > 4 ? 2 : 1;
        this.root.activeTick();
        this.ticks++;
        this.lastError = null;
        if (this.debugOverlay) this.updateDebugOverlay();
    }

    reset(exitType = ExitType.Standard) {
        if (!this.root || !this.entity?.isValid) return false;
        try {
            this.root.exit(exitType);
            this.root.enter();
            this.isRunning = true;
            return true;
        } catch (error) {
            console.warn(`[PlayerBrainComponent] reset failed: ${error}`);
            return false;
        }
    }

    destroy() {
        this._dead = true;
        PlayerBrainComponent._unregister(this);
        this._swimming = false;
        try { system.clearRun(this._runner); } catch {}
        for (const unsubscribe of this._eventUnsubscribers ?? []) {
            try { unsubscribe(); } catch {}
        }
        this._eventUnsubscribers = [];
        this.entityDieListeners?.clear();
        this.playerBreakBlockListeners?.clear();
        this.playerEmoteListeners?.clear();
        try { this.stop(ExitType.Shutdown); } catch {}
        try { this.featureReacherEmitter?.destroy?.(); } catch {}
        this.featureReacherEmitter = null;
        this.featureScanner = null;
    }

    releaseBody() {
        try { (this.entity ?? this.controller)?.stopMoving?.(); } catch {}
        try { (this.entity ?? this.controller)?.stopBreakingBlock?.(); } catch {}
        try { (this.entity ?? this.controller)?.stopUsingItem?.(); } catch {}
        try { (this.controller?.entity === this.entity ? this.controller : this.entity)?.stopSwimming?.(); } catch {}
        this._swimming = false;
    }

    /** AI Players' water detector: swim only while the body is in water. */
    updateSwimming() {
        const entity = this.entity;
        if (!entity?.isValid) return;
        const controller = this.controller?.entity === entity ? this.controller : entity;
        let inWater = false;
        try { inWater = entity.isInWater === true; } catch { inWater = false; }
        if (inWater) {
            if (this._swimming) return;
            try { controller?.swim?.(); this._swimming = true; } catch {}
        } else if (this._swimming || entity.isSwimming === true) {
            try { controller?.stopSwimming?.(); } catch {}
            this._swimming = false;
        }
    }

    pause() { this.isPaused = true; this.releaseBody(); return this; }
    resume() { this.isPaused = false; return this; }
    togglePause() {
        this.isPaused = !this.isPaused;
        if (this.isPaused) this.releaseBody();
        return this.isPaused;
    }
    get isAutonomous() { return !this.isPaused; }
    setAutonomous(enabled) {
        this.isPaused = !enabled;
        if (this.isPaused) this.releaseBody();
        return this;
    }

    isRoutineEnabled(identifier) { return this.toggles.isEnabled(identifier); }
    get activeRoutine() { return this.root?.currentSubstate?.identifier ?? null; }
    get activePath() {
        try { return this.root?.getLeafAddress() ?? null; } catch { return null; }
    }
    getScores() { return this.root?.scores ?? {}; }
    get routines() { return this.toggles.identifiers(); }
    getDiagram() {
        try { return StateUtils.generateMermaidDiagram(this.root); } catch { return ''; }
    }

    getStatusLine() {
        if (this.isPaused) return `§7paused §8(was ${this.activeRoutine ?? 'idle'})`;
        const routine = this.activeRoutine;
        if (!routine) return '§8idle (no routine chosen)';
        const score = this.getScores()[routine];
        const scoreText = typeof score === 'number' ? ` §8(${score.toFixed(2)})` : '';
        const leaf = this.activePath;
        const detail = leaf && leaf !== `root/${routine}` ? ` §7→ ${leaf.split('/').slice(2).join('/')}` : '';
        return `§f${routine.replace(/^routine:/, '')}${scoreText}${detail}`;
    }

    get needs() {
        const health = this.context?.get?.('health');
        const hunger = this.context?.get?.('hunger');
        const enemies = this.context?.get?.('nearby_enemies');
        const healthRatio = health && health.maxHealth ? health.currentHealth / health.maxHealth : null;
        return {
            health: healthRatio,
            hunger: typeof hunger === 'number' ? Math.max(0, Math.min(1, hunger / 20)) : null,
            threats: Array.isArray(enemies) ? enemies.length : 0,
        };
    }

    get planSummary() {
        const routine = this.activeRoutine;
        if (!routine) return 'nothing yet';
        const tail = (this.activePath ?? '').split('/').slice(2).join(' / ');
        return tail ? `${routine} → ${tail}` : routine;
    }

    noteFailure(step, reason) {
        this.lastFailure = { step, reason, at: system.currentTick };
    }

    setDebugOverlay(on) {
        this.debugOverlay = Boolean(on);
        if (!this.debugOverlay) this.clearDebugOverlay();
        return this.debugOverlay;
    }
    clearDebugOverlay() {
        try { if (this.entity?.isValid) this.entity.nameTag = this.controller?.name ?? this.entity?.nameTag ?? ''; } catch {}
    }
    setStatusError(message) { this.lastError = message; }
    updateDebugOverlay() {
        const entity = this.entity;
        if (!entity?.isValid) return;
        const now = system.currentTick ?? 0;
        if (now - (this._overlayAt ?? 0) < 10) return;
        this._overlayAt = now;
        try { entity.nameTag = `${this.controller?.name ?? 'bot'}\n${this.getStatusLine()}`; } catch {}
    }
}

export default PlayerBrainComponent;
