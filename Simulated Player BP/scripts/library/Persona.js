import { world } from '@minecraft/server';
import { getPlayerSkin } from '@minecraft/server-gametest';

const KEY = 'persona_lib';
const CHUNK = 30000; // dynamic property strings have a size limit, so store in chunks

const pool = new Map(); // key -> piece
let loaded = false;

const pieceKey = (p) => `${p.type}|${p.id}|${p.packId}|${p.productId}`;
const clean = (p) => ({
    id: String(p.id),
    packId: String(p.packId),
    productId: String(p.productId),
    type: p.type,
    ...(p.isDefaultPiece !== undefined && { isDefaultPiece: Boolean(p.isDefaultPiece) }),
});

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

/** Add every piece from a player's current skin to the pool. Returns how many were new. */
export function harvest(player) {
    load();
    let added = 0;
    const skin = getPlayerSkin(player);
    for (const p of skin?.personaPieces ?? []) {
        const k = pieceKey(p);
        if (!pool.has(k)) { pool.set(k, clean(p)); added++; }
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
        if (!pool.has(k)) { pool.set(k, clean(p)); added++; }
    }
    if (added) save();
    return added;
}

export const piecesOfType = (type) => { load(); return [...pool.values()].filter((p) => p.type === type); };
export const librarySize = () => { load(); return pool.size; };

/* ---------- random avatar ---------- */

// Body-part pieces the bot keeps from its current skin (not randomized).
// I don't know which types the game strictly requires, so adjust this list if skins break.
const BASE_TYPES = new Set(['Skeleton', 'Skin', 'Body', 'Arms', 'LeftArm', 'RightArm', 'Legs', 'LeftLeg', 'RightLeg']);

// Always rolled if the pool has a piece of that type
const CORE_TYPES = ['Hair', 'Eyes', 'Mouth', 'Feet'];

// Optional slots and the chance each one is filled
const OPTIONAL_CHANCE = {
    Outerwear: 0.25, FaceAccessory: 0.2, Hands: 0.2, Head: 0.15,
    FacialHair: 0.15, Back: 0.15, Capes: 0.1, Hood: 0.05,
};

const SKIN_TONES = [
    [0.96, 0.84, 0.72], [0.89, 0.72, 0.58], [0.78, 0.58, 0.42],
    [0.62, 0.43, 0.30], [0.45, 0.30, 0.20], [0.30, 0.20, 0.14],
];

/**
 * Build a random PlayerSkinData. Pass the bot's current skin so its base body pieces are kept.
 * With an empty library you only get random arm size + skin color.
 */
export function randomSkinData(current = {}, rng = Math.random) {
    load();
    const pieces = (current.personaPieces ?? []).filter((p) => BASE_TYPES.has(p.type)).map(clean);

    const add = (type) => {
        const list = piecesOfType(type);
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

/** Optional: grow the pool automatically whenever a player joins. */
export function enableAutoHarvest() {
    world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
        if (initialSpawn) harvest(player);
    });
}