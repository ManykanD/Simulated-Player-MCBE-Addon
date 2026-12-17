import { resolvePersonaAsset, resolvePersonaAssetsForSkin, listPersonaAssets } from './PersonaAssets.js';
import { system, world } from '@minecraft/server';
import { getPlayerSkin } from '@minecraft/server-gametest';

import catalog from '../data/PersonaPieces.js';
import { PERSONA_BODY_SKELETON_VARIANTS } from '../data/PersonaBasePieces.js';
const KEY = 'persona_lib';
const CHUNK = 30000; // dynamic property strings have a size limit, so store in chunks
const HARVEST_RETRIES = 40;
let autoHarvestEnabled = false;

const pieceKey = (p) => `${p.type}|${p.id}|${p.packId}|${p.productId}`;
const clean = (p) => ({
    id: String(p.id),
    packId: String(p.packId),
    productId: String(p.productId),
    type: p.type,
    ...(p.isDefaultPiece !== undefined && { isDefaultPiece: Boolean(p.isDefaultPiece) }),
});

// Pieces from the generated catalog file (memory only, never saved to the world)
const staticPool = new Map(catalog.map((p) => [pieceKey(p), clean(p)]));

// Pieces harvested from real players (saved in world dynamic properties)
/** @type {Map<string, PlayerPersonaPiece} */
const pool = new Map();
let loaded = false;

function load() {
    if (loaded) return;
    loaded = true;
    const n = world.getDynamicProperty(`${KEY}_n`) ?? 0;
    let json = '';
    for (let i = 0; i < n; i++) json += world.getDynamicProperty(`${KEY}_${i}`) ?? '';
    try {
        for (const p of JSON.parse(json || '[]')) pool.set(pieceKey(p), p);
    } catch { /* corrupt data: start empty */ }
}

function save() {
    const json = JSON.stringify([...pool.values()]);
    const n = Math.ceil(json.length / CHUNK);
    const old = world.getDynamicProperty(`${KEY}_n`) ?? 0;
    for (let i = 0; i < n; i++) {
        world.setDynamicProperty(`${KEY}_${i}`, json.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    for (let i = n; i < old; i++) world.setDynamicProperty(`${KEY}_${i}`, undefined);
    world.setDynamicProperty(`${KEY}_n`, n);
}

function readSkin(player) {
    try {
        return getPlayerSkin(player);
    } catch {
        return null;
    }
}

/** Add every piece from a player's current skin to the saved pool. Returns how many were new. */
export function harvest(player) {
    load();
    let added = 0;
    const skin = readSkin(player);
    for (const p of skin?.personaPieces ?? []) {
        const k = pieceKey(p);
        if (!pool.has(k) && !staticPool.has(k)) { pool.set(k, clean(p)); added++; }
    }
    if (added) save();
    return added;
}

/** Add pieces from your own data: [{ id, packId, productId, type }] */
export function seed(pieces) {
    load();
    let added = 0;
    for (const p of pieces) {
        const k = pieceKey(p);
        if (!pool.has(k) && !staticPool.has(k)) { pool.set(k, clean(p)); added++; }
    }
    if (added) save();
    return added;
}

const allPieces = () => {
    load();
    return [...staticPool.values(), ...pool.values()];
};

export const piecesOfType = (type) => allPieces().filter((p) => p.type === type);
export const librarySize = () => allPieces().length;

/* ---------- random avatar ---------- */

/**
 * Existing base/body pieces are preserved. If a skin has no Body record, the
 * bundled built-in body/skeleton metadata supplies a matched default rig.
 */
const BASE_TYPES = new Set([
    'ClassicSkin',
    'Arms',
    'LeftArm',
    'RightArm',
    'Legs',
    'LeftLeg',
    'RightLeg'
]);

// Cosmetic pieces that are always rolled when the pool has one.
const CORE_TYPES = [
    'Skin',
    'Hair',
    'Eyes',
    'Mouth',
    'Feet',
];

// Optional slots and the chance each one is filled
/**
 * Optional cosmetic slots. 'Head' (hats/accessories) and 'Capes' are deliberately
 * excluded: some catalog entries reference assets this client does not ship, which
 * produces Molang errors like
 *   [Molang][error]-persona-... | Error processing expression
 * when the skin is applied. Better a plain avatar than a broken one.
 */
const OPTIONAL_CHANCE = {
    Outerwear: 0.25, FaceAccessory: 0.2, Hands: 0.2,
    FacialHair: 0.15, Back: 0.15, Hood: 0.05,
};

const SKIN_TONES = [
    [0.98, 0.87, 0.76], [0.94, 0.80, 0.66], [0.89, 0.74, 0.59],
    [0.84, 0.67, 0.51], [0.79, 0.61, 0.45], [0.74, 0.56, 0.40],
    [0.69, 0.51, 0.37], [0.64, 0.46, 0.33], [0.59, 0.41, 0.29],
    [0.54, 0.37, 0.26], [0.49, 0.33, 0.23], [0.44, 0.29, 0.20],
    [0.39, 0.25, 0.17], [0.34, 0.21, 0.15], [0.30, 0.18, 0.13],
];

/**
 * Build a random PlayerSkinData. Pass the bot's current skin so its base body pieces are kept.
 * With an empty library you only get random arm size + skin color.
 * @param {import("@minecraft/server-gametest").PlayerSkinData} current
 */
export function randomSkinData(current = {}, rng = Math.random) {
    const everything = allPieces();
    const currentPieces = current.personaPieces ?? [];
    // Body and Skeleton are a single rig selection. Do not retain the previous
    // pair: each generated avatar rolls a fresh built-in variant, just as it
    // independently rolls armSize below. Keeping the pair together prevents
    // mismatched body proportions and skeleton geometry.
    const pieces = currentPieces
        .filter((piece) => BASE_TYPES.has(piece.type) && piece.type !== 'Body' && piece.type !== 'Skeleton')
        .map(clean);

    const variants = Object.entries(PERSONA_BODY_SKELETON_VARIANTS);
    if (variants.length) {
        const index = Math.min(variants.length - 1, Math.floor(rng() * variants.length));
        const [, selectedRig] = variants[index];
        if (selectedRig?.body) pieces.push(clean(selectedRig.body));
        if (selectedRig?.skeleton) pieces.push(clean(selectedRig.skeleton));
    }

    const add = (type) => {
        const list = everything.filter((p) => p.type === type);
        if (!list.length) return false;
        pieces.push(list[Math.floor(rng() * list.length)]);
        return true;
    };

    // Dress replaces Top + Bottom
    if (rng() < 0.12 && add('Dress')) {
        // done
    } else {
        add('Top');
        if (!(rng() < 0.2 && add('HighPants'))) add('Bottom');
    }

    for (const t of CORE_TYPES) add(t);
    for (const [t, chance] of Object.entries(OPTIONAL_CHANCE)) if (rng() < chance) add(t);

    const [red, green, blue] = SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)];
    return {
        armSize: rng() < 0.5 ? 'Slim' : 'Wide',
        personaPieces: pieces,
        skinColor: { red, green, blue },
    };
}


/**
 * Replace only Hair and Eyes Persona piece selections in an existing skin.
 * This changes native cosmetic styles, not hair/iris colors; the current public
 * Script API does not expose Persona piece tint colors.
 */
export function randomHairAndEyeSkinData(current = {}, rng = Math.random) {
    load();
    const replacedTypes = new Set(['Hair', 'Eyes']);
    const personaPieces = (current.personaPieces ?? [])
        .filter((piece) => !replacedTypes.has(piece.type))
        .map(clean);
    for (const type of ['Hair', 'Eyes']) {
        const candidates = piecesOfType(type);
        if (candidates.length) {
            personaPieces.push(clean(candidates[Math.floor(rng() * candidates.length)]));
        }
    }
    const result = { ...current, personaPieces };
    delete result.pieceTintColors;
    return result;
}

function harvestWhenReady(player, attempt = 0) {
    if (!player?.isValid) return;
    const skin = readSkin(player);
    if (skin?.personaPieces?.length) seed(skin.personaPieces);
    if (skin?.personaPieces?.some((piece) => piece.type === 'Skeleton')) return;
    if (attempt < HARVEST_RETRIES) {
        system.runTimeout(() => harvestWhenReady(player, attempt + 1), 5);
    }
}

/** Grow the saved pool from online players, retrying while their skin data loads. */
export function enableAutoHarvest() {
    if (autoHarvestEnabled) return;
    autoHarvestEnabled = true;
    world.afterEvents.playerSpawn.subscribe(({ player }) => harvestWhenReady(player));
    try {
        for (const player of world.getAllPlayers()) harvestWhenReady(player);
    } catch { /* world player list is not ready yet */ }
}
// Catalog metadata helpers; previewUrl values are thumbnails only, not in-game textures.
export { resolvePersonaAsset, resolvePersonaAssetsForSkin, listPersonaAssets };
