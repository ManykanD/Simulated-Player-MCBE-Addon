// ArtificialPlayer.js — wrapper around GameTest's SimulatedPlayer.
// The underlying SimulatedPlayer is a true private field (#body): nothing outside this class can touch it.

import { spawnSimulatedPlayer, getPlayerSkin } from '@minecraft/server-gametest';
import MobComponentManager from '../mob-components/MobComponentManager.js';
import { world, system, DimensionTypes, GameMode } from '@minecraft/server';

import { VectorN } from '../library/VectorN.js';
import { harvest as harvestPersonaPieces, randomSkinData, randomHairAndEyeSkinData, seed as seedPersonaPieces } from '../library/PersonaAlt.js';
import { getCraftable, craft, canCraft } from '../helpers/Recipe.js';
import EnemyData from '../data/EnemyData.js';
import { PlayerBrainComponent } from '../player-brain/PlayerBrainComponent.js';
import { sortInventory as sortContainer } from '../player-brain/steps/helpers.js';
import BedHelper from '../helpers/BedHelper.js';
import { getHome } from '../player-brain/support/simulated/HomeMarker.js';

// NOTE: only runtime values are imported above. Interfaces (Vector3, RGB, DimensionLocation,
// PlayerSkinData, PlayerPersonaPiece...) have no runtime export, so they are referenced as JSDoc types only.

/** @typedef {import('@minecraft/server').Vector3} Vector3 */
/** @typedef {import('@minecraft/server').DimensionLocation} DimensionLocation */
/** @typedef {import('@minecraft/server').RGB} RGB */
/** @typedef {import('@minecraft/server').Entity} Entity */
/** @typedef {import('@minecraft/server').Player} Player */
/** @typedef {import('@minecraft/server').ItemStack} ItemStack */
/** @typedef {import('@minecraft/server').Direction} Direction */
/** @typedef {import('@minecraft/server-gametest').PlayerPersonaPiece} PlayerPersonaPiece */
/** @typedef {import('@minecraft/server-gametest').PlayerSkinData} PlayerSkinData */
/** @typedef {import('@minecraft/server-gametest').MoveToOptions} MoveToOptions */
/** @typedef {import('@minecraft/server-gametest').LookDuration} LookDuration */
/** @typedef {import('@minecraft/server-gametest').NavigationResult} NavigationResult */

/**
 * @typedef {Object} SimulatedPlayerOptions
 * @property {string} [name="Simulated Player"] Name for the player. If taken, " (1)", " (2)"... is appended.
 * @property {DimensionLocation} [location] Where the player spawns (defaults to the overworld origin).
 * @property {GameMode} [mode="Survival"] Game mode assigned on spawn.
 * @property {boolean} [randomSkin=false] Give the player a random avatar on spawn.
 * @property {boolean} [autonomy=true] Attach the autonomous brain on spawn (false = puppet mode, driven by menus/commands only).
 * @property {Player} [owner] Player that created the bot (used by follow logic).
 */

/**
 * @typedef {Object} TeleportOptions
 * @property {("Player" | "Location")} [type="Location"] Target type for the teleport destination.
 * @property {Player | ArtificialPlayer} [player] Target player (required if type is "Player").
 * @property {DimensionLocation | Vector3} [location] Target coordinates (required if type is "Location").
 * @property {Vector3} [facingLocation] A location the player should look at after teleporting.
 * @property {boolean} [keepVelocity=false] Whether the player keeps its velocity.
 */

/**
 * @typedef {Object} SkinOptions
 * @property {("Slim" | "Wide")} [armSize="Wide"]
 * @property {PlayerPersonaPiece[]} [personaPieces=[]]
 * @property {RGB} [skinColor]
 */

const DEFAULT_PREFIX = ' (';
const DEFAULT_SUFFIX = ')';
const DEFAULT_LOCATION = VectorN.zero(3);
const MAX_SKIN_RETRIES = 40;

function getMarkedHomeSpawnLocation() {
    const home = getHome();
    return home ? BedHelper.getHomeSpawnLocation(home.dimension, home.location) : null;
}

// const currentDimensions = new Map(
//     DimensionTypes.getAll().map(type => [type.typeId, world.getDimension(type.typeId)])
// );

/** 
 * Every live wrapper. Module-private; use ArtificialPlayer.getAll() from outside. 
 * @type {ArtificialPlayer[]}
 */
const active = [];

/**
 * Resolves naming collisions by appending an incremental suffix to the requested name.
 * @param {string|undefined} requested
 * @param {string} [fallback="Simulated Player"]
 * @param {string} [idPrefix=" ("]
 * @param {string} [idSuffix=")"]
 * @returns {string}
 */
function registerName(requested, fallback = 'Simulated Player', idPrefix = DEFAULT_PREFIX, idSuffix = DEFAULT_SUFFIX) {
    const baseName = (requested && requested.trim() !== '') ? requested.trim() : fallback;
    const activeNames = world.getAllPlayers().map(p => p.name);

    if (!activeNames.includes(baseName)) return baseName;

    let counter = 1;
    while (true) {
        const candidateName = `${baseName}${idPrefix}${counter}${idSuffix}`;
        if (!activeNames.includes(candidateName)) return candidateName;
        counter++;
    }
}

/** @param {number} val */
const clamp = (val) => Math.min(Math.max(typeof val === 'number' ? val : 0, 0), 1);

const isArtificialPlayerSymbol = Symbol('isArtificialPlayer');

export class ArtificialPlayer {
    #body;
    #name;
    #tag;
    #connected = false;
    /** @type {Brain | null} */
    #brain = null;
    /** @type {import('@minecraft/server').Player | null} */
    #owner = null;
    /** Per-bot auto-jump override (null = follow ArtificialPlayer.features.autoJump) */
    #autoJump = null;
    /** Entity id, kept so a dead body can be found again after respawning */
    #bodyId = null;
    /** Last spot where the bot stood safely; respawn falls back to it */
    #lastSafe = null;
    /** Tick the bot died, or null while it is alive */
    #deadSince = null;
    /** Whether an attached brain was autonomous before death; null means none was attached. */
    #brainAutonomousBeforeDeath = null;
    #respawnAttempts = 0;
    #deaths = 0;
    /** Where the bot was last told to walk (drives auto-jump direction) */
    #walkGoal = null;
    /** Hotbar slot we are scrolling towards (null = idle) */
    #scrollTarget = null;
    /** Guards the spawn-time skin retry */
    #skinRetrying = false;

    static #loop = undefined;
    static #hurtSubscribed = false;
    static #deathSubscribed = false;

    /**
     * Feature toggles / performance knobs.
     *  - autoJump:        hop over one block obstacles while walking
     *  - brainInterval:   ticks between brain updates (1 matches AI Players)
     *  - autoJumpInterval:ticks between obstacle scans
     */
    /**
     * @property {boolean} autoJump           hop over one block obstacles
     * @property {number}  brainInterval      fixed ticks between brain updates (auto-tune off)
     * @property {number}  autoJumpInterval   ticks between obstacle scans
     * @property {boolean} autoTuneBrain      optionally throttle brainInterval under high script load
     * @property {number}  brainBudgetMs      script time per bot-tick before throttling further
     */
    static features = {
        autoJump: true,
        autoJumpInterval: 3,
        autoRespawn: true,
        autoRespawnDelay: 20,
        brainInterval: 1,
        autoTuneBrain: false,
        brainBudgetMs: 3,
    };

    /** Live auto-tune state (interval actually used, smoothed cost). */
    static #tuning = { interval: 1, avgMs: 0 };

    /**
     * Pick the brain tick interval.
     *
     * Keep the configured normal cadence as the minimum. Under load, auto-tuning
     * may increase the interval, but it never accelerates the brain below that base.
     * @param {number} count live bots
     * @param {number} msPerBot measured ms per bot tick
     */
    static tuneBrainInterval(count, msPerBot) {
        const tuning = ArtificialPlayer.#tuning;
        if (Number.isFinite(msPerBot) && msPerBot >= 0) {
            tuning.avgMs = tuning.avgMs * 0.85 + msPerBot * 0.15;
        }

        // AI Players processes its BigBrain state component once per game tick.
        // Keep that one-tick cadence by default; adaptive throttling is opt-in.
        if (!ArtificialPlayer.features.autoTuneBrain) {
            ArtificialPlayer.#tuning.interval = Math.max(1, Math.min(10, ArtificialPlayer.features.brainInterval | 0));
            return;
        }
        const baseInterval = Math.max(1, Math.min(10, ArtificialPlayer.features.brainInterval | 0));
        const floor = Math.min(10, baseInterval + Math.floor(Math.max(0, count - 2) / 6));
        const budget = Math.max(4, Number(ArtificialPlayer.features.brainBudgetMs) || 8);

        let interval = tuning.interval;
        if (tuning.avgMs > budget) interval += 1;
        else if (tuning.avgMs < budget * 0.4 && interval > floor) interval -= 1;

        tuning.interval = Math.max(floor, Math.min(4, interval));
    }

    /** Move the selected hotbar slot one step toward #scrollTarget. */
    #advanceScroll() {
        if (this.#scrollTarget === null) return;
        try {
            const current = this.slot;
            if (current === this.#scrollTarget) {
                this.#scrollTarget = null;
                return;
            }
            this.slot = current + (this.#scrollTarget > current ? 1 : -1);
        } catch {
            this.#scrollTarget = null;
        }
    }

    /**
     * Select a hotbar slot the way a player scrolls to it: one slot per tick.
     * The target slot is what useItemInSlotOnBlock() receives, so actions do not
     * have to wait for the animation.
     * @param {number} slot 0-8
     */
    scrollToSlot(slot) {
        if (!Number.isFinite(slot) || slot < 0 || slot > 8) return;
        this.#scrollTarget = slot;
    }

    /** Jump straight to a slot, no animation (menus and internal use). */
    set slotImmediate(slot) {
        this.#scrollTarget = null;
        try {
            this.slot = slot;
        } catch { /* not connected */ }
    }

    /**
     * Auto-jump for this bot only. `null` means "follow the global setting".
     * @returns {boolean}
     */
    get autoJump() {
        return this.#autoJump ?? ArtificialPlayer.features.autoJump;
    }

    /** @param {boolean|null} value */
    set autoJump(value) {
        this.#autoJump = value === null ? null : Boolean(value);
    }

    /** True when this bot has its own auto-jump setting. */
    get hasOwnAutoJump() {
        return this.#autoJump !== null;
    }

    /** Turn auto-jump on/off for every simulated player (existing and future). */
    static setAutoJumpAll(enabled) {
        ArtificialPlayer.features.autoJump = Boolean(enabled);
        for (const sp of active) sp.#autoJump = null; // drop per-bot overrides
    }

    /** Auto-tune stats for menus / debugging. */
    static getBrainStats() {
        return {
            interval: ArtificialPlayer.#tuning.interval,
            avgMs: ArtificialPlayer.#tuning.avgMs,
            bots: active.length,
        };
    }

    /**
     * Spawn a Simulated Player.
     * @param {SimulatedPlayerOptions} [options]
     */
    constructor(options = {}) {
        this.#name = registerName(options.name, 'Simulated Player');
        this.#tag = `ArtificialPlayer:${this.#name}`;

        const homeSpawn = options.autonomy !== false ? getMarkedHomeSpawnLocation() : null;
        const spawn = homeSpawn ?? options.location ?? {
            dimension: world.getDimension('overworld'),
            ...DEFAULT_LOCATION
        };
        const mode = options.mode ?? GameMode.Survival;

        this.#owner = options.owner ?? null;
        this.#body = spawnSimulatedPlayer(spawn, this.#name, mode);
        this.#connected = true;
        this.#bodyId = this.#body?.id ?? null;
        this.#rememberSafeSpot();
        this.#body.addTag(this.#tag);
        this.#body.addTag('spui:player');
        if (homeSpawn) {
            try { this.#body.setSpawnPoint(homeSpawn); }
            catch (error) { console.warn(`[ArtificialPlayer] could not set home spawn for ${this.#name}: ${error}`); }
        }
        try { MobComponentManager.attach(this.#body, { bot: this, owner: this.#owner }); } catch {}

        active.push(this);
        ArtificialPlayer.#startLoop();

        if (options.randomSkin) this.randomizeSkin();

        // Autonomy is the default: the bot starts thinking (and feeding itself)
        // the moment it spawns instead of waiting to be commanded.
        if (options.autonomy !== false) this.#attachBrainWhenReady();
    }

    /**
     * Attach the brain as soon as the underlying body is usable.
     * A freshly spawned simulated player can report isValid = false for a tick,
     * so this retries a few times instead of silently leaving a puppet behind.
     * @param {number} [attempt=0]
     */
    #attachBrainWhenReady(attempt = 0) {
        const tryAttach = () => {
            if (!this.#connected) return;
            try {
                if (!this.isValid) {
                    if (attempt < 40) this.#attachBrainWhenReady(attempt + 1);
                    return;
                }
                if (!this.#brain) this.attachBrain();
            } catch (e) {
                console.warn(`[ArtificialPlayer] could not start the brain for ${this.#name}: ${e}`);
            }
        };

        if (!this.isValid || attempt > 0) system.runTimeout(tryAttach, 1);
        else tryAttach();
    }

    /* ------------------------------------------------------------------ *
     *  Static helpers
     * ------------------------------------------------------------------ */

    /** All currently connected SPlayers (a copy). */
    static getAll() { return [...active]; }

    /** Find a wrapper by its player name. */
    static getByName(name) { return active.find(p => p.#name === name); }

    /** Find the wrapper that owns a given entity/player object, if any. */
    static from(entity) { return active.find(p => p.#body === entity); }

    /** True if the value is an ArtificialPlayer. */
    static isArtificialPlayer(value) { return Boolean(value && value[isArtificialPlayerSymbol]); }

    /** Disconnect every simulated player. */
    static disconnectAll() { for (const p of ArtificialPlayer.getAll()) p.disconnect(); }

    /** Unwrap an ArtificialPlayer into its raw entity; pass anything else through untouched. */
    static #raw(x) { return x && x[isArtificialPlayerSymbol] ? x.#body : x; }

    /**
     * Port of AI Players' EntityHitComponent.isValidHitSource: decides whether an
     * entity that damaged a bot counts as an enemy. Players, ignored types,
     * protected entities/types and named entities (pets, renamed mobs) never do.
     * @param {any} entity
     * @returns {boolean}
     */
    static isValidHitSource(entity) {
        try {
            if (!entity?.isValid) return false;
            if (entity.typeId === 'minecraft:player') return false;
            if (EnemyData.IgnoredTypes.includes(entity.typeId)) return false;
            if (EnemyData.ProtectedTypes.includes(entity.typeId)) return false;
            if (typeof entity.hasTag === 'function' && entity.hasTag(EnemyData.ProtectedTag)) return false;
            if (entity.nameTag !== '' && entity.nameTag != null) return false;
            return true;
        } catch {
            return false;
        }
    }

    static #startLoop() {
        if (ArtificialPlayer.#loop !== undefined) return;

        // Retaliation: whoever damages a bot becomes its target for a while,
        // even if it is not in the monster family. Mirrors AI Players'
        // EntityHitComponent.isValidHitSource: players, protected entities and
        // named entities (pets, renamed mobs) are never treated as enemies.
        if (!ArtificialPlayer.#hurtSubscribed) {
            ArtificialPlayer.#hurtSubscribed = true;
            try {
                world.afterEvents.entityHurt.subscribe((event) => {
                    const victim = event.hurtEntity;
                    const attacker = event.damageSource?.damagingEntity;
                    if (!victim || !attacker) return;
                    const sp = ArtificialPlayer.from(victim);
                    if (!sp) return;
                    try {
                        if (ArtificialPlayer.isValidHitSource(attacker)) {
                            // Register the hit source as an enemy, like AI Players.
                            try { attacker.addTag(EnemyData.EnemyTag); } catch { /* gone */ }
                            sp.#brain?.context?.remember('attacker', attacker);
                            sp.#brain?.context?.remember('attacker_at', system.currentTick);
                        }
                    } catch { /* brain not ready */ }
                });
            } catch (e) {
                console.warn(`[ArtificialPlayer] entityHurt subscription unavailable: ${e}`);
            }
        }
        // Auto respawn: every simulated player comes back after dying, at its bed
        // if it slept in one, otherwise where it last stood.
        if (!ArtificialPlayer.#deathSubscribed) {
            ArtificialPlayer.#deathSubscribed = true;
            try {
                world.afterEvents.entityDie.subscribe((event) => {
                    const sp = ArtificialPlayer.from(event.deadEntity);
                    if (!sp) return;
                    sp.#onDeath();
                });
            } catch (e) {
                console.warn(`[ArtificialPlayer] entityDie subscription unavailable: ${e}`);
            }
        }
        ArtificialPlayer.#loop = system.runInterval(() => {
            const tick = system.currentTick;
            const brainInterval = Math.max(1, ArtificialPlayer.#tuning.interval | 0);
            const jumpInterval = Math.max(1, ArtificialPlayer.features.autoJumpInterval | 0);

            const started = Date.now();
            let ticked = 0;

            for (let i = active.length - 1; i >= 0; i--) {
                const sp = active[i];
                // A dead bot is handled by the respawn path, not dropped: its body
                // stops reporting valid the moment it dies.
                if (sp.#deadSince !== null) {
                    sp.#tickRespawn(tick);
                    continue;
                }
                if (!sp.isValid) {
                    sp.#connected = false;
                    active.splice(i, 1);
                    continue;
                }
                if ((tick + i) % 20 === 0) sp.#rememberSafeSpot();

                // Stagger bots across ticks so N bots never all think in the same tick.
                const brainPaused = sp.#brain?.isPaused === true;
                const autoJumpOn = (sp.#autoJump ?? ArtificialPlayer.features.autoJump) && !brainPaused;
                if (autoJumpOn && (tick + i) % jumpInterval === 0) sp.#hopObstacle();
                // Drive native SimulatedPlayer brains here so the configured
                // and auto-tuned interval controls actual state-tree processing.
                if (sp.#brain && !brainPaused && (tick + i) % brainInterval === 0) {
                    try {
                        sp.#brain.tick();
                        ticked++;
                    } catch (error) {
                        console.warn(`[ArtificialPlayer] brain tick failed for ${sp.#name}: ${error}`);
                    }
                }
            }

            if (ticked > 0) {
                const msPerBot = (Date.now() - started) / ticked;
                ArtificialPlayer.tuneBrainInterval(active.length, msPerBot);
            }
        }, 1);
    }

    /* ------------------------------------------------------------------ *
     *  Internals
     * ------------------------------------------------------------------ */

    /** The live body, or a clear error if disconnected. */
    #b() {
        if (!this.#connected) throw new Error(`${this.#name} is not connected.`);
        return this.#body;
    }

    /** Keep the movement target used by the auto-jump obstacle probe current. */
    #setWalkGoal(location) {
        const goal = location?.location ?? location;
        this.#walkGoal = goal &&
            Number.isFinite(goal.x) &&
            Number.isFinite(goal.y) &&
            Number.isFinite(goal.z)
            ? { x: goal.x, y: goal.y, z: goal.z }
            : null;
    }

    /** Remember the last spot the body stood safely on. */
    #rememberSafeSpot() {
        try {
            const b = this.#body;
            if (!b?.isValid) return;
            if (typeof b.isOnGround === 'boolean' && !b.isOnGround) return;
            const location = b.location;
            if (!location) return;
            this.#lastSafe = {
                x: location.x,
                y: location.y,
                z: location.z,
                dimensionId: b.dimension?.id ?? 'overworld'
            };
        } catch {
            // body mid-removal: keep the previous spot
        }
    }

    /** Where the bot would come back if it died right now. */
    get respawnLocation() { return this.#lastSafe ? { ...this.#lastSafe } : null; }

    /** How many times this bot has died and been brought back. */
    get deaths() { return this.#deaths; }

    /** True while the bot is waiting to come back. */
    get isDead() { return this.#deadSince !== null; }

    /** Called from the death event: start the respawn countdown. */
    #onDeath() {
        this.#deaths++;
        this.#deadSince = system.currentTick;
        this.#respawnAttempts = 0;
        this.#walkGoal = null;
        this.#brainAutonomousBeforeDeath = this.#brain ? this.#brain.isAutonomous : null;
        try { this.#brain?.pause?.(); } catch { /* brain may already be torn down */ }
    }

    /** Retry the respawn on a countdown, backing off with each failure. */
    #tickRespawn(tick) {
        if (!ArtificialPlayer.features.autoRespawn) return;
        const delay = Math.max(1, ArtificialPlayer.features.autoRespawnDelay | 0);
        const wait = delay * Math.min(this.#respawnAttempts + 1, 3);
        if (tick - this.#deadSince < wait) return;
        this.#respawnAttempts++;
        if (this.#respawnAttempts > 6) {
            // Give up quietly: a body that cannot come back would otherwise be
            // retried forever and cost a run per attempt.
            console.warn(`[ArtificialPlayer] ${this.#name} could not respawn; giving up.`);
            this.#deadSince = null;
            return;
        }
        if (this.#reviveBody()) {
            this.#deadSince = null;
            this.#respawnAttempts = 0;
        }
    }

    /** Bring the body back, reusing it if the engine allows, else rebuilding it. */
    #reviveBody() {
        // 1. The player object often accepts a respawn and comes back at its bed.
        try {
            if (typeof this.#body?.respawn === 'function' && this.#body.respawn()) {
                if (this.#body.isValid) return this.#afterRespawn(this.#body);
            }
        } catch {
            // the old object is gone; fall through to a fresh body
        }
        // 2. A living entity may already carry the same id (respawn replaced it).
        try {
            const found = world.getEntity?.(this.#bodyId);
            if (found?.isValid) return this.#afterRespawn(found);
        } catch {
            // getEntity unavailable on this version
        }
        // 3. Last resort: a new body where the bot last stood.
        try {
            const spot = this.#lastSafe ?? { x: 0, y: 64, z: 0, dimensionId: 'overworld' };
            const dimension = world.getDimension(spot.dimensionId ?? 'overworld');
            const body = spawnSimulatedPlayer(
                { dimension, x: spot.x, y: spot.y, z: spot.z },
                this.#name,
                GameMode.Survival
            );
            if (body) return this.#afterRespawn(body);
        } catch (e) {
            console.warn(`[ArtificialPlayer] respawn for ${this.#name} failed: ${e}`);
        }
        return false;
    }

    /** Adopt a live body, re-tag it, and restore its previous brain setting. */
    #afterRespawn(body) {
        this.#body = body;
        this.#bodyId = body.id ?? this.#bodyId;
        this.#connected = true;
        this.#walkGoal = null;
        try { body.addTag(this.#tag); body.addTag('spui:player'); } catch { /* already tagged */ }
        if (!active.includes(this)) active.push(this);
        ArtificialPlayer.#startLoop();
        // The tree caches the old entity, so attach a fresh brain only if this
        // bot had one before death, preserving an intentional autonomy pause.
        const autonomous = this.#brainAutonomousBeforeDeath;
        this.#brainAutonomousBeforeDeath = null;
        if (autonomous !== null) {
            try { this.attachBrain().setAutonomous(autonomous); }
            catch (e) { console.warn(`[ArtificialPlayer] brain after respawn: ${e}\n${e?.stack ?? ""}`); }
            if (autonomous) this.#spawnAtMarkedHome(body);
        }
        return true;
    }

    #spawnAtMarkedHome(body) {
        const homeSpawn = getMarkedHomeSpawnLocation();
        if (!homeSpawn || !body?.isValid) return false;
        const location = { x: homeSpawn.x, y: homeSpawn.y, z: homeSpawn.z };
        try {
            body.teleport(location, { dimension: homeSpawn.dimension, keepVelocity: false });
            body.setSpawnPoint(homeSpawn);
            this.#lastSafe = {
                ...location,
                dimensionId: homeSpawn.dimension.id ?? 'overworld'
            };
            return true;
        } catch (error) {
            console.warn(`[ArtificialPlayer] could not respawn ${this.#name} at its marked home: ${error}`);
            return false;
        }
    }

    /** Hop over one-block obstructions in the direction the bot is moving. */
    #hopObstacle() {
        const b = this.#body;
        try {
            if (!b?.isValid) return;
            if (typeof b.isOnGround === 'boolean' && !b.isOnGround) return;

            // Which way is the bot going? The walk order is the honest answer: a
            // body's view direction follows whatever it is looking at, which may
            // be a block it is working on rather than the way it is walking.
            let dir = null;
            const goal = this.#walkGoal;
            if (goal && typeof goal.x === 'number') {
                const dx = goal.x - b.location.x;
                const dz = goal.z - b.location.z;
                const length = Math.hypot(dx, dz);
                if (length > 0.35) dir = { x: dx / length, z: dz / length };
            }
            if (!dir) {
                const velocity = b.getVelocity();
                const speed = Math.hypot(velocity?.x ?? 0, velocity?.z ?? 0);
                if (speed > 0.01) dir = { x: velocity.x / speed, z: velocity.z / speed };
            }
            if (!dir) {
                const view = b.getViewDirection();
                const flat = Math.hypot(view?.x ?? 0, view?.z ?? 0);
                if (!flat) return;
                dir = { x: view.x / flat, z: view.z / flat };
            }

            // Probe the block the body is about to walk into. A jump is only worth
            // it when that block is solid and the two above it are free.
            const ahead = 0.7;
            const x = Math.floor(b.location.x + dir.x * ahead);
            const z = Math.floor(b.location.z + dir.z * ahead);
            const feetY = Math.floor(b.location.y + 0.1);
            const dim = b.dimension;
            const feet = dim.getBlock({ x, y: feetY, z });
            const torso = dim.getBlock({ x, y: feetY + 1, z });
            const headroom = dim.getBlock({ x, y: feetY + 2, z });

            if (!feet || feet.isAir || feet.isLiquid) return;
            const clear = (block) => !block || block.isAir || block.isLiquid;
            if (!clear(torso) || !clear(headroom)) return;
            b.jump();
        } catch {
            // unloaded chunk / entity mid-removal: skip this tick
        }
    }

    /* ------------------------------------------------------------------ *
     *  Identity & state
     * ------------------------------------------------------------------ */

    /* ------------------------------------------------------------------ *
     *  Entity-compatible methods
     *
     *  A SimulatedPlayer entity exposes getVelocity()/getViewDirection()/
     *  lookAt() directly; the brain and the path code call the wrapper the
     *  same way, so mirror them here.
     * ------------------------------------------------------------------ */

    /** Body velocity vector. */
    getVelocity() { return this.#b().getVelocity(); }

    /** Unit vector the player is looking along. */
    getViewDirection() { return this.#b().getViewDirection(); }

    /** Body yaw/pitch. */
    getRotation() { return this.#b().getRotation(); }

    /** Eye position. */
    getHeadLocation() { return this.#b().getHeadLocation(); }

    /** Aim at an entity, block or Vector3 location. */
    lookAt(target, duration) {
        const body = this.#b();
        const lookDuration = ArtificialPlayer.lookDurationOf(duration);
        const rawTarget = ArtificialPlayer.#raw(target);

        // Keep entity targeting on the dedicated SimulatedPlayer API.
        if (rawTarget && rawTarget !== body && typeof rawTarget.id === 'string') {
            try {
                body.lookAtEntity(rawTarget, lookDuration);
                return true;
            } catch { /* try the resolved point below */ }
        }

        const location = ArtificialPlayer.lookTargetOf(target);
        if (!location) return false;

        // Entity.lookAt() is unsupported for SimulatedPlayer in this runtime.
        // Use only the dedicated GameTest methods on the native player body.
        try {
            if (target?.permutation && typeof body.lookAtBlock === 'function') {
                body.lookAtBlock({ x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) }, lookDuration);
            } else if (typeof body.lookAtLocation === 'function') {
                body.lookAtLocation({ x: location.x, y: location.y, z: location.z }, lookDuration);
            } else {
                return false;
            }
            return true;
        } catch {
            return false;
        }
    }

    /** Resolves anything reasonable into a point to look at. */
    static lookTargetOf(target) {
        if (!target) return null;
        if (Array.isArray(target) && typeof target[0] === 'number') return { x: target[0], y: target[1], z: target[2] };
        if (typeof target.x === 'number' && typeof target.y === 'number' && typeof target.z === 'number') return target;
        const location = target.location ?? target.headLocation;
        if (!location || typeof location.x !== 'number') return null;
        // Entities expose a head location; use it so aiming does not nod.
        const head = target.getHeadLocation?.();
        if (head && typeof head.y === 'number') return head;
        if (target.permutation && typeof target.typeId === 'string') {
            return {
                x: Math.floor(location.x) + 0.5,
                y: Math.floor(location.y) + 0.5,
                z: Math.floor(location.z) + 0.5
            };
        }
        return location;
    }

    static lookDurationOf(duration) {
        if (duration === 'Instant' || duration === 'Continuous' || duration === 'UntilMove') return duration;
        return 'Continuous';
    }

    /** True when the target is already within a couple of degrees of the view. */
    isLookingAt(location) {
        try {
            const eye = this.getHeadLocation?.() ?? this.#b().location;
            const view = this.getViewDirection?.();
            if (!eye || !view) return false;
            const dx = location.x - eye.x;
            const dy = location.y - eye.y;
            const dz = location.z - eye.z;
            const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (length === 0) return true;
            const dot = (dx / length) * view.x + (dy / length) * view.y + (dz / length) * view.z;
            return dot >= Math.cos(8 * Math.PI / 180);
        } catch {
            return false;
        }
    }

    /** The player's (unique) name. */
    get name() { return this.#name; }

    /** The tag this wrapper put on its player. */
    get tag() { return this.#tag; }

    /** Entity id of the underlying player. */
    get id() { return this.#b().id; }

    /** True while the wrapper is connected and the underlying player still exists. */
    get isValid() {
        if (!this.#connected) return false;
        try {
            const v = this.#body.isValid;
            return typeof v === 'function' ? Boolean(this.#body.isValid()) : Boolean(v);
        } catch {
            return false;
        }
    }

    /** Whether the wrapper is still connected. */
    get connected() { return this.#connected; }

    /** Current game mode. */
    get gameMode() { return this.#b().getGameMode(); }
    set gameMode(v) { this.#b().setGameMode(v); }

    /** @returns {GameMode} */
    getGameMode() { return this.#b().getGameMode(); }
    /** @param {GameMode} [mode] */
    setGameMode(mode) { this.#b().setGameMode(mode); }

    /* ------------------------------------------------------------------ *
     *  Position & orientation (read-only live values)
     * ------------------------------------------------------------------ */

    /** Current location (live). */
    get location() { return this.#b().location; }
    /** Current dimension (live). */
    get dimension() { return this.#b().dimension; }
    /** Head location. */
    get headLocation() { return this.#b().getHeadLocation(); }
    /** Rotation of the head across pitch and yaw (SimulatedPlayer.headRotation). */
    get headRotation() { return this.#b().headRotation; }
    /** Body rotation (pitch/yaw). */
    get rotation() { return this.#b().getRotation(); }
    /** Current velocity vector. */
    get velocity() { return this.#b().getVelocity(); }
    /** Normalized view direction. */
    get viewDirection() { return this.#b().getViewDirection(); }

    /* ------------------------------------------------------------------ *
     *  Boolean state flags
     * ------------------------------------------------------------------ */

    /** Whether the player is sneaking. Editable. */
    get isSneaking() { return this.#b().isSneaking; }
    set isSneaking(v) {
        if (typeof v !== 'boolean') throw new Error('isSneaking needs a boolean.');
        this.#b().isSneaking = v;
    }

    /** Alias of isSneaking. */
    get shift() { return this.isSneaking; }
    set shift(v) { this.isSneaking = v; }

    /** Whether the player is sprinting. Editable. */
    get isSprinting() { return this.#b().isSprinting; }
    set isSprinting(v) {
        if (typeof v !== 'boolean') throw new Error('isSprinting needs a boolean.');
        this.#b().isSprinting = v;
    }

    /** Whether the player is flying (creative/spectator, or via fly()). */
    get isFlying() { return this.#b().isFlying; }
    /** Whether the player is gliding with an Elytra. */
    get isGliding() { return this.#b().isGliding; }
    /** Whether the player is holding the jump action. */
    get isJumping() { return this.#b().isJumping; }
    /** Whether the player is currently emoting. */
    get isEmoting() { return this.#b().isEmoting; }
    /** Whether the player is standing on the ground. */
    get isOnGround() { return this.#b().isOnGround; }
    /** Whether the player is in water. */
    get isInWater() { return this.#b().isInWater; }
    /** Whether the player is swimming. */
    get isSwimming() { return this.#b().isSwimming; }
    /** Whether the player is sleeping. */
    get isSleeping() { return this.#b().isSleeping; }
    /** Whether the player is climbing. */
    get isClimbing() { return this.#b().isClimbing; }
    /** Whether the player is falling. */
    get isFalling() { return this.#b().isFalling; }

    /* ------------------------------------------------------------------ *
     *  Health, XP, inventory
     * ------------------------------------------------------------------ */

    /** Current health, or undefined if the component is unavailable. */
    get health() { return this.#b().getComponent('minecraft:health')?.currentValue; }
    /** Maximum health. */
    get maxHealth() { return this.#b().getComponent('minecraft:health')?.effectiveMax; }

    /** Current experience level. */
    get level() { return this.#b().level; }
    /** XP earned at the current level. */
    get xpEarnedAtCurrentLevel() { return this.#b().xpEarnedAtCurrentLevel; }
    /** Total XP needed for the next level. */
    get totalXpNeededForNextLevel() { return this.#b().totalXpNeededForNextLevel; }
    /** @returns {number} total XP */
    getTotalXp() { return this.#b().getTotalXp(); }
    /** @param {number} amount @returns {number} current experience */
    addExperience(amount) { return this.#b().addExperience(amount); }
    /** @param {number} amount @returns {number} current level */
    addLevels(amount) { return this.#b().addLevels(amount); }
    resetLevel() { this.#b().resetLevel(); }

    /** The player's inventory container (the container itself, not the body). */
    get inventory() { return this.#b().getComponent('minecraft:inventory')?.container; }

    /** Equipment component (armor, offhand...). */
    get equippable() { return this.#b().getComponent('minecraft:equippable'); }

    /** Selected hotbar slot index. Editable. */
    get slot() { return this.#b().selectedSlotIndex; }
    set slot(v) {
        if (!Number.isInteger(v) || v < 0 || v > 8) throw new Error('slot must be an integer from 0 to 8.');
        this.#b().selectedSlotIndex = v;
    }

    /** Alias of slot. */
    get selectedSlotIndex() { return this.slot; }
    set selectedSlotIndex(v) { this.slot = v; }

    /** The item in the selected slot, if any. */
    get selectedItem() { return this.inventory?.getItem(this.slot); }

    /** @param {ItemStack} itemStack */
    eatItem(itemStack) {
        try {
            const body = this.#b();
            const inventory = body.getComponent('minecraft:inventory')?.container;
            const hunger = body.getComponent('minecraft:player.hunger');
            const food = itemStack?.getComponent('minecraft:food');
            const nutrition = food?.nutrition;
            if (!inventory || !hunger || !Number.isFinite(nutrition) || nutrition <= 0) return false;
            if (hunger.currentValue >= hunger.effectiveMax && !food.canAlwaysEat) return false;

            let slot = -1;
            for (let index = 0; index < inventory.size; index++) {
                if (inventory.getItem(index)?.typeId === itemStack.typeId) {
                    slot = index;
                    break;
                }
            }
            if (slot < 0) return false;

            const stack = inventory.getItem(slot);
            if (!stack || hunger.setCurrentValue(Math.min(hunger.effectiveMax, hunger.currentValue + nutrition)) === false) return false;
            if (stack.amount > 1) {
                stack.amount--;
                inventory.setItem(slot, stack);
            } else {
                inventory.setItem(slot, undefined);
            }
            return true;
        } catch {
            return false;
        }
    }
    /** @param {string} category @returns {number} */
    getItemCooldown(category) { return this.#b().getItemCooldown(category); }
    /** @param {string} category @param {number} ticks */
    startItemCooldown(category, ticks) { this.#b().startItemCooldown(category, ticks); }

    /** @returns {DimensionLocation | undefined} */
    getSpawnPoint() { return this.#b().getSpawnPoint(); }
    /** @param {DimensionLocation} [spawnPoint] */
    setSpawnPoint(spawnPoint) { this.#b().setSpawnPoint(spawnPoint); }

    /* ------------------------------------------------------------------ *
     *  Entity-level helpers
     * ------------------------------------------------------------------ */

    /** Name tag above the head. Editable. */
    get nameTag() { return this.#b().nameTag; }
    set nameTag(v) { this.#b().nameTag = String(v); }

    /** @param {string} tag */
    hasTag(tag) { return this.#b().hasTag(tag); }
    /** @param {string} tag */
    addTag(tag) { return this.#b().addTag(tag); }
    /** @param {string} tag */
    removeTag(tag) { return this.#b().removeTag(tag); }
    getTags() { return this.#b().getTags(); }

    /** @param {string} id component id, e.g. "minecraft:health"
     *  Never let an unknown component id take a routine down. */
    getComponent(id) {
        try {
            return this.#b().getComponent(id);
        } catch {
            return undefined;
        }
    }

    /** Run a command as this player. @param {string} command */
    runCommand(command) { return this.#b().runCommand(command); }

    /** Kill the player. */
    kill() { return this.#b().kill(); }

    /** @param {number} amount @param {object} [options] */
    applyDamage(amount, options) { return this.#b().applyDamage(amount, options); }

    /** @param {string} effectType @param {number} duration @param {object} [options] */
    addEffect(effectType, duration, options) { return this.#b().addEffect(effectType, duration, options); }
    /** @param {string} effectType */
    removeEffect(effectType) { return this.#b().removeEffect(effectType); }
    /** @param {string} effectType */
    getEffect(effectType) { return this.#b().getEffect(effectType); }
    getEffects() { return this.#b().getEffects(); }

    /** @param {object} [options] */
    getBlockFromViewDirection(options) { return this.#b().getBlockFromViewDirection(options); }
    /** @param {object} [options] */
    getEntitiesFromViewDirection(options) { return this.#b().getEntitiesFromViewDirection(options); }

    /* ------------------------------------------------------------------ *
     *  Brain
     * ------------------------------------------------------------------ */

    /**
     * The raw simulated player entity (escape hatch for systems that need the
     * native entity, e.g. the PlayerBrain context).
     * @returns {import('@minecraft/server').Player}
     */
    get entity() { return this.#b(); }

    /** The player that created this bot, if any. */
    get owner() { return this.#owner; }
    set owner(player) { this.#owner = player ?? null; }

    /** True when the entity has the registered AI Players-style brain component. */
    get hasBrain() {
        return !!this.#body?.getMobComponent?.("BigBrainComponent");
    }

    /**
     * The actual entity-registered brain component, created on first access.
     * Retrieval follows AI Players' Entity#getMobComponent contract.
     */
    get brain() {
        return this.#body?.getMobComponent?.("BigBrainComponent") ?? this.attachBrain();
    }

    /**
     * Register the brain through MobComponentManager rather than constructing
     * an unregistered brain instance on the ArtificialPlayer wrapper.
     * @param {{owner?: import('@minecraft/server').Player}} [options]
     */
    attachBrain(options = {}) {
        if (!this.isValid) throw new Error(`Cannot attach a brain: ${this.#name} is not connected.`);
        MobComponentManager.attach(this.#body, {
            includeBrain: true,
            controller: this,
            owner: options.owner ?? this.#owner
        });
        this.#brain = this.#body.getMobComponent?.("BigBrainComponent") ?? null;
        if (!this.#brain) throw new Error(`BigBrainComponent was not registered for ${this.#name}.`);

        // The brain/context must keep the exact native SimulatedPlayer object.
        // The ArtificialPlayer wrapper is attached separately as a controller adapter.
        if (this.#brain.entity !== this.#body || this.#brain.context?.entity !== this.#body) {
            throw new Error(`Brain context for ${this.#name} is not bound to its native SimulatedPlayer.`);
        }
        this.#brain.controller = this;
        if (this.#brain.context) {
            this.#brain.context.controller = this;
            this.#brain.context.owner = options.owner ?? this.#owner ?? null;
        }
        return this.#brain;
    }

    /** Stop and unregister only the brain; other entity components remain active. */
    detachBrain() {
        if (!this.#body) return;
        MobComponentManager.detachComponent(this.#body, "BigBrainComponent");
        this.#brain = null;
    }

    /* ------------------------------------------------------------------ *
     *  Skin
     * ------------------------------------------------------------------ */

    /**
     * Current skin data.
     * @type {PlayerSkinData}
     */
    get skin() { return getPlayerSkin(this.#b()); }

    /** Replace the skin with a SkinOptions / PlayerSkinData object. */
    set skin(v) {
        if (v && typeof v === 'object') this.setSkin(v);
    }

    /**
     * Sets the skin. Calling it with NO options (or an empty object) generates a random avatar.
     * @param {SkinOptions} [options]
     */
    setSkin(options) {
        if (!options || (typeof options === 'object' && Object.keys(options).length === 0)) {
            this.randomizeSkin();
            return;
        }

        const skinData = { armSize: options.armSize ?? 'Wide' };

        if (Array.isArray(options.personaPieces)) {
            skinData.personaPieces = options.personaPieces.map(piece => ({
                id: String(piece.id),
                packId: String(piece.packId),
                productId: String(piece.productId),
                type: piece.type,
                ...(piece.isDefaultPiece !== undefined && { isDefaultPiece: Boolean(piece.isDefaultPiece) })
            }));
        }

        if (options.skinColor && typeof options.skinColor === 'object') {
            skinData.skinColor = {
                red: clamp(options.skinColor.red),
                green: clamp(options.skinColor.green),
                blue: clamp(options.skinColor.blue)
            };
        }

        this.#b().setSkin(skinData);
    }

    /**
     * Generate and apply a random avatar, keeping the bot's base body pieces.
     * @returns {boolean} false if the skin couldn't be read/applied (e.g. entity not fully loaded yet)
     */
    randomizeSkin() {
        return this.#randomizeSkin(0);
    }

    /** Reroll only native Persona Hair and Eyes pieces, preserving the rest of the outfit. */
    randomizeHairAndEyes() {
        try {
            if (!this.isValid) return false;
            const current = this.skin;
            if (!current || !Array.isArray(current.personaPieces)) return false;
            seedPersonaPieces(current.personaPieces);
            const updated = randomHairAndEyeSkinData(current);
            this.setSkin(updated);
            this.#reapplySkin(updated, 0);
            return true;
        } catch (error) {
            console.warn(`[ArtificialPlayer] randomizeHairAndEyes failed for ${this.#name}: ${error}`);
            return false;
        }
    }

    /** Backward-compatible alias. Rerolls styles, not colors; Script API tint is not exposed. */
    randomizeCosmeticColors() {
        return this.randomizeHairAndEyes();
    }

    #randomizeSkin(attempt) {
        try {
            if (!this.isValid) return this.#queueSkinRetry(attempt);
            const current = this.skin;
            if (!current || !Array.isArray(current.personaPieces)) {
                return this.#queueSkinRetry(attempt);
            }
            // Keep the real base pieces (Skeleton/Body) in the persona library so
            // every later roll can rebuild a complete, renderable avatar.
            seedPersonaPieces(current?.personaPieces ?? []);
            if (this.#owner?.isValid) harvestPersonaPieces(this.#owner);

            const data = randomSkinData(current);
            if (!data.personaPieces.some((piece) => piece.type === 'Skeleton')) {
                return this.#queueSkinRetry(attempt);
            }
            this.setSkin(data);
            this.#reapplySkin(data, 0);
            return true;
        } catch (e) {
            if (this.#queueSkinRetry(attempt)) return true;
            console.warn(`[ArtificialPlayer] randomizeSkin failed for ${this.#name}: ${e}`);
            return false;
        }
    }

    #queueSkinRetry(attempt) {
        if (this.#skinRetrying) return true;
        if (attempt >= MAX_SKIN_RETRIES) return false;
        this.#skinRetrying = true;
        system.runTimeout(() => {
            this.#skinRetrying = false;
            if (this.#connected) this.#randomizeSkin(attempt + 1);
        }, Math.min(20, 5 + attempt * 2));
        return true;
    }

    /**
     * Tidy the inventory: merge duplicate stacks and group items by kind
     * (tools, armour, food, building blocks, materials).
     * @returns {number} slots rewritten
     */
    sortInventory() {
        try {
            const container = this.inventory;
            if (!container) return 0;
            return sortContainer(container);
        } catch {
            return 0;
        }
    }

    /**
     * Persona skins are assembled client side and the first setSkin() right after
     * a spawn/roll is sometimes dropped before it renders. Re-applying the same
     * data a couple of times a few ticks apart makes it stick.
     * @param {object} data PlayerSkinData
     * @param {number} attempt
     */
    #reapplySkin(data, attempt) {
        if (attempt >= 2) return;
        system.runTimeout(() => {
            if (!this.isValid) return;
            try {
                this.setSkin(data);
            } catch { /* entity gone */ }
            this.#reapplySkin(data, attempt + 1);
        }, attempt === 0 ? 3 : 10);
    }

    /**
     * The bot's current skin as JSON — handy for grabbing the real persona piece
     * ids (including the Skeleton/base pieces) that the public catalogs omit.
     * @returns {string}
     */
    dumpSkinJson() {
        try {
            const skin = this.skin ?? {};
            return JSON.stringify({
                armSize: skin.armSize,
                skinColor: skin.skinColor,
                personaPieces: (skin.personaPieces ?? []).map((piece) => ({
                    id: piece.id,
                    packId: piece.packId,
                    productId: piece.productId,
                    type: piece.type,
                    isDefaultPiece: piece.isDefaultPiece,
                })),
            }, null, 2);
        } catch (e) {
            return JSON.stringify({ error: String(e?.message ?? e) });
        }
    }

    /* ------------------------------------------------------------------ *
     *  Movement
     * ------------------------------------------------------------------ */

    /**
     * Teleports to another player or a location.
     * @param {TeleportOptions} [options]
     */
    teleport(options = {}) {
        const body = this.#b();
        const type = options.type || 'Location';
        // Players reject keepVelocity, so it is never passed on.
        const nativeOptions = {};
        if (options.facingLocation) nativeOptions.facingLocation = options.facingLocation;

        switch (type) {
            case 'Player': {
                const target = ArtificialPlayer.#raw(options.player);
                if (!target) throw new Error("TeleportOptions.player is required when type is 'Player'.");
                try {
                    body.teleport(target.location, { dimension: target.dimension, ...nativeOptions });
                } catch {
                    body.teleport(target.location);
                }
                break;
            }
            case 'Location': {
                if (!options.location) throw new Error("TeleportOptions.location is required when type is 'Location'.");
                try {
                    body.teleport(options.location, {
                        dimension: options.location.dimension || body.dimension,
                        ...nativeOptions
                    });
                } catch {
                    body.teleport(options.location);
                }
                break;
            }
            default:
                throw new Error(`Unknown teleport type: ${type}`);
        }
    }

    /**
     * Walk in a direction relative to the GameTest (west/east, north/south).
     * @param {number} westEast @param {number} northSouth @param {number} [speed=1] 0 to 1
     */
    move(westEast, northSouth, speed = 1) { this.#b().move(westEast, northSouth, speed); }

    /**
     * Walk relative to the player's current rotation.
     * @param {number} leftRight @param {number} backwardForward @param {number} [speed=1] 0 to 1
     */
    moveRelative(leftRight, backwardForward, speed = 1) { this.#b().moveRelative(leftRight, backwardForward, speed); }

    /** Straight-line move to a block. @param {Vector3} blockLocation @param {MoveToOptions} [options] */
    moveToBlock(blockLocation, options) {
        this.#setWalkGoal(blockLocation);
        this.#b().moveToBlock(blockLocation, options);
    }

    /** Straight-line move to a location. @param {Vector3} location @param {MoveToOptions} [options] */
    moveToLocation(location, options) {
        this.#setWalkGoal(location);
        this.#b().moveToLocation(location, options);
    }

    /** Pathfind to a block. @param {Vector3} blockLocation @param {number} [speed=1] @returns {NavigationResult} */
    navigateToBlock(blockLocation, speed = 1) {
        this.#setWalkGoal(blockLocation);
        return this.#b().navigateToBlock(blockLocation, speed);
    }

    /** Pathfind to (follow) an entity or ArtificialPlayer. @param {Entity | ArtificialPlayer} entity @param {number} [speed=1] @returns {NavigationResult} */
    navigateToEntity(entity, speed = 1) {
        const target = ArtificialPlayer.#raw(entity);
        this.#setWalkGoal(target?.location);
        return this.#b().navigateToEntity(target, speed);
    }

    /** Pathfind to a location. @param {Vector3} location @param {number} [speed=1] @returns {NavigationResult} */
    navigateToLocation(location, speed = 1) {
        this.#setWalkGoal(location);
        return this.#b().navigateToLocation(location, speed);
    }

    /** Follow a route of locations. @param {Vector3[]} locations @param {number} [speed=1] */
    navigateToLocations(locations, speed = 1) {
        this.#setWalkGoal(Array.isArray(locations) ? locations[0] : null);
        this.#b().navigateToLocations(locations, speed);
    }

    /**
     * Convenience: pathfind to an entity, ArtificialPlayer, location, or a route (array of locations).
     * @param {Entity | ArtificialPlayer | Vector3 | Vector3[]} target @param {number} [speed=1]
     */
    navigateTo(target, speed = 1) {
        if (Array.isArray(target)) return this.navigateToLocations(target, speed);
        const raw = ArtificialPlayer.#raw(target);
        if (raw && typeof raw.typeId === 'string') return this.navigateToEntity(raw, speed);
        return this.navigateToLocation(raw, speed);
    }

    /** Turn by an angle relative to the current rotation. @param {number} degrees */
    rotateBody(degrees) { this.#b().rotateBody(degrees); }

    /** Turn to face an angle relative to the GameTest. @param {number} degrees */
    setBodyRotation(degrees) { this.#b().setBodyRotation(degrees); }

    /**
     * Valid LookDuration values. Note there is NO 'Once' — the enum is only
     * Continuous / Instant / UntilMove, and passing anything else makes the call
     * throw or be ignored (which is why bots used to stare straight ahead).
     */
    static LOOK_DURATIONS = new Set(['Continuous', 'Instant', 'UntilMove']);

    /** Coerce anything into a real LookDuration (defaults to Continuous). */
    static normalizeLookDuration(duration) {
        return ArtificialPlayer.LOOK_DURATIONS.has(duration) ? duration : 'Continuous';
    }

    /** @param {Vector3} blockLocation @param {LookDuration} [duration] */
    lookAtBlock(blockLocation, duration) {
        return this.#b().lookAtBlock(blockLocation, ArtificialPlayer.normalizeLookDuration(duration));
    }

    /** @param {Entity | ArtificialPlayer} entity @param {LookDuration} [duration] */
    lookAtEntity(entity, duration) {
        return this.#b().lookAtEntity(ArtificialPlayer.#raw(entity), ArtificialPlayer.normalizeLookDuration(duration));
    }

    /** @param {Vector3} location @param {LookDuration} [duration] */
    lookAtLocation(location, duration) {
        return this.#b().lookAtLocation(location, ArtificialPlayer.normalizeLookDuration(duration));
    }

    /** @returns {boolean} true if a jump was performed */
    jump() { return this.#b().jump(); }

    stopMoving() {
        this.#walkGoal = null;
        this.#b().stopMoving();
    }

    /** Start flying as in creative mode (Elytra: see glide). */
    fly() { this.#b().fly(); }
    stopFlying() { this.#b().stopFlying(); }

    /** @returns {boolean} true if gliding began (needs Elytra, in the air) */
    glide() { return this.#b().glide(); }
    stopGliding() { this.#b().stopGliding(); }

    swim() { this.#b().swim(); }
    stopSwimming() { this.#b().stopSwimming(); }

    /** Respawn after death. @returns {boolean} */
    respawn() { return this.#b().respawn(); }

    /* ------------------------------------------------------------------ *
     *  Combat & interaction
     * ------------------------------------------------------------------ */

    /** Attack swipe at whatever the head raycast hits. @returns {boolean} */
    attack() { return this.#b().attack(); }

    /** Attack a specific entity or ArtificialPlayer at any distance. @param {Entity | ArtificialPlayer} entity @returns {boolean} */
    attackEntity(entity) { return this.#b().attackEntity(ArtificialPlayer.#raw(entity)); }

    /** Break a block (respects game mode). @param {Vector3} blockLocation @param {Direction} [direction] @returns {boolean} */
    breakBlock(blockLocation, direction) { return this.#b().breakBlock(blockLocation, direction); }

    /** Hold the break action on a block, the way a player holds down the button. */
    /** True when the live body can hold the break action down. */
    hasHoldToBreak() {
        try {
            return typeof this.#b().startBreakingBlock === "function";
        } catch {
            return false;
        }
    }

    /** Hold the break action on a block. Returns false when unsupported. */
    startBreakingBlock(blockOrLocation) {
        let body;
        try {
            body = this.#b();
        } catch {
            return false;
        }
        const start = body.startBreakingBlock;
        if (typeof start !== "function") return false;
        let argument = blockOrLocation;
        if (blockOrLocation && typeof blockOrLocation.x === "number") {
            try {
                argument = body.dimension.getBlock(blockOrLocation) ?? blockOrLocation;
            } catch {
                argument = blockOrLocation;
            }
        }
        try {
            start.call(body, argument);
            return true;
        } catch {
            return false;
        }
    }

    /** Release the break action. Returns false when unsupported. */
    stopBreakingBlock() {
        let body;
        try {
            body = this.#b();
        } catch {
            return false;
        }
        const stop = body.stopBreakingBlock;
        if (typeof stop !== "function") return false;
        try {
            stop.call(body);
            return true;
        } catch {
            return false;
        }
    }

    /** Interact with the first block/entity under the crosshair (6 block range). @returns {boolean} */
    interact() { return this.#b().interact(); }

    /** @param {Vector3} blockLocation @param {Direction} [direction] @returns {boolean} */
    interactWithBlock(blockLocation, direction) { return this.#b().interactWithBlock(blockLocation, direction); }

    /** @param {Entity | ArtificialPlayer} entity @returns {boolean} */
    interactWithEntity(entity) { return this.#b().interactWithEntity(ArtificialPlayer.#raw(entity)); }

    stopInteracting() { this.#b().stopInteracting(); }

    /** Let go of the item being used, e.g. after eating or placing. */
    releaseItem() { return this.#b().releaseItem(); }

    /** @param {number} [slot=0] */
    startBuild(slot = 0) { this.#b().startBuild(slot); }
    stopBuild() { this.#b().stopBuild(); }

    /* ------------------------------------------------------------------ *
     *  Items
     * ------------------------------------------------------------------ */

    /** @param {ItemStack} itemStack @param {boolean} [selectSlot=false] @returns {boolean} */
    giveItem(itemStack, selectSlot = false) { return this.#b().giveItem(itemStack, selectSlot); }

    /** @param {ItemStack} itemStack @param {number} slot @param {boolean} [selectSlot=false] @returns {boolean} */
    setItem(itemStack, slot, selectSlot = false) { return this.#b().setItem(itemStack, slot, selectSlot); }

    /** Drop the selected item. @returns {boolean} */
    dropSelectedItem() { return this.#b().dropSelectedItem(); }

    /** Use an item (not consumed). @param {ItemStack} itemStack @returns {boolean} */
    useItem(itemStack) { return this.#b().useItem(itemStack); }

    /** @param {number} slot @returns {boolean} */
    useItemInSlot(slot) { return this.#b().useItemInSlot(slot); }

    /**
     * @param {ItemStack} itemStack @param {Vector3} blockLocation
     * @param {Direction} [direction] @param {Vector3} [faceLocation] @returns {boolean}
     */
    useItemOnBlock(itemStack, blockLocation, direction, faceLocation) {
        return this.#b().useItemOnBlock(itemStack, blockLocation, direction, faceLocation);
    }

    /**
     * @param {number} slot @param {Vector3} blockLocation
     * @param {Direction} [direction] @param {Vector3} [faceLocation] @returns {boolean}
     */
    useItemInSlotOnBlock(slot, blockLocation, direction, faceLocation) {
        return this.#b().useItemInSlotOnBlock(slot, blockLocation, direction, faceLocation);
    }

    /** Stop using the active item. @returns {ItemStack | undefined} the item that was in use */
    stopUsingItem() { return this.#b().stopUsingItem(); }

    /**
     * Play an animation defined for the native player entity.
     * @param {string} animationName
     * @param {import('@minecraft/server').PlayAnimationOptions} [options]
     */
    playAnimation(animationName, options) {
        return this.#b().playAnimation(animationName, options);
    }

    /* ------------------------------------------------------------------ *
     *  Chat & lifecycle
     * ------------------------------------------------------------------ */

    /** Send a chat message as this player. @param {string} message */
    chat(message) { this.#b().chat(String(message)); }

    /** Disconnect the player from the world and stop tracking it. */
    disconnect() {
        if (!this.#connected) return;
        this.detachBrain();
        this.#connected = false;
        const i = active.indexOf(this);
        if (i !== -1) active.splice(i, 1);
        try { this.#body.disconnect(); } catch { }
    }
}

ArtificialPlayer.prototype[isArtificialPlayerSymbol] = true;