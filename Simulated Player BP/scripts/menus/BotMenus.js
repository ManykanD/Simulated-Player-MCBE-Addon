// BotMenus.js — "Booleans" and "Functions" menus for the Simulated Player panel.
// Every SimulatedPlayer method from the docs is listed under a category / sub-category.

import { ItemStack } from '@minecraft/server';
import UI from '../library/UI.js';

/** @typedef {import('../classes/ArtificialPlayer.js').ArtificialPlayer} ArtificialPlayer */

const ENTITY_RANGE = 32;
const IGNORED_TYPES = new Set(['minecraft:item', 'minecraft:xp_orb']);

/* ---------------------------------------------------------------------- *
 *  Small helpers
 * ---------------------------------------------------------------------- */

const fmtNum = (n) => String(Math.round(n * 10) / 10);

const num = (s, label) => {
    const text = String(s).trim();
    const n = Number(text);
    if (text === '' || Number.isNaN(n)) throw new Error(`${label}: "${s}" is not a number`);
    return n;
};

const parseVec = (str, label) => {
    const parts = String(str).trim().split(/[\s,]+/);
    if (parts.length !== 3) throw new Error(`${label}: use "x y z"`);
    return { x: num(parts[0], label), y: num(parts[1], label), z: num(parts[2], label) };
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const withNamespace = (id) => (String(id).includes(':') ? String(id) : `minecraft:${id}`);

/** Turn any function result into a short chat string. */
function fmt(r) {
    if (r === undefined || r === null) return '§adone';
    if (typeof r === 'boolean') return r ? '§atrue' : '§cfalse';
    if (typeof r === 'object' && typeof r.isFullPath === 'boolean') {
        return `§aisFullPath=${r.isFullPath}, ${r.getPath().length} waypoints`;
    }
    if (typeof r === 'object' && typeof r.typeId === 'string') {
        return `§a${r.typeId}${r.amount ? ` x${r.amount}` : ''}`;
    }
    return `§a${JSON.stringify(r)}`;
}

/** Is the bot still usable? Tells the player if not. */
function alive(p, bot) {
    if (bot && bot.isValid) return true;
    p.sendMessage('§cThis simulated player is no longer available.');
    return false;
}

/* ---------------------------------------------------------------------- *
 *  Parameter types: how each argument is asked for and read back
 *  fields(spec, ctx, index) -> modal fields    read(values, spec, ctx, index) -> argument
 * ---------------------------------------------------------------------- */

const TYPES = {
    // x / y / z text fields, defaulting to where the admin is standing
    vec3: {
        fields: (s, c) => {
            const loc = c.p.location;
            return ['X', 'Y', 'Z'].map((axis, i) => {
                let v = [loc.x, loc.y, loc.z][i];
                if (s.block || s.solid) v = Math.floor(v) - (s.solid && axis === 'Y' ? 1 : 0);
                else v = Math.round(v * 10) / 10;
                return { type: 'textField', label: `${s.label} ${axis}`, placeholder: axis, defaultValue: String(v) };
            });
        },
        read: (v, s) => ({ x: num(v[0], s.label), y: num(v[1], s.label), z: num(v[2], s.label) }),
    },

    // optional "x y z" (blank = none)
    vec3opt: {
        fields: (s) => [{ type: 'textField', label: `${s.label} (x y z, blank = none)`, placeholder: 'x y z', defaultValue: '' }],
        read: (v, s) => (String(v[0]).trim() === '' ? undefined : parseVec(v[0], s.label)),
    },

    // "x y z; x y z; ..."
    vec3list: {
        fields: (s, c) => {
            const l = c.p.location;
            return [{
                type: 'textField',
                label: `${s.label} (x y z; x y z; ...)`,
                placeholder: 'x y z; x y z',
                defaultValue: `${fmtNum(l.x)} ${fmtNum(l.y)} ${fmtNum(l.z)}`,
            }];
        },
        read: (v, s) => {
            const list = String(v[0]).split(';').map((x) => x.trim()).filter(Boolean).map((x) => parseVec(x, s.label));
            if (!list.length) throw new Error(`${s.label}: add at least one location`);
            return list;
        },
    },

    // 0..1 (slider 0..10)
    speed: {
        fields: (s) => [{ type: 'slider', label: `${s.label ?? 'Speed'} (0-10 = 0.0-1.0)`, min: 0, max: 10, step: 1, defaultValue: 10 }],
        read: (v) => v[0] / 10,
    },

    // -1..1 (slider -10..10)
    axis: {
        fields: (s) => [{ type: 'slider', label: `${s.label} (-10..10 = -1.0..1.0)`, min: -10, max: 10, step: 1, defaultValue: 0 }],
        read: (v) => v[0] / 10,
    },

    // degrees
    angle: {
        fields: (s) => [{ type: 'slider', label: `${s.label ?? 'Angle'} (degrees)`, min: -180, max: 180, step: 5, defaultValue: 0 }],
        read: (v) => v[0],
    },

    // inventory / hotbar slot
    slot: {
        fields: (s) => [{ type: 'slider', label: s.label ?? 'Slot', min: s.min ?? 0, max: s.max ?? 35, step: 1, defaultValue: s.min ?? 0 }],
        read: (v) => v[0],
    },

    // nearby entity picker
    entity: {
        fields: (s, c, i) => {
            const bot = c.bot;
            const list = bot.dimension
                .getEntities({ location: bot.location, maxDistance: ENTITY_RANGE })
                .filter((e) => e.id !== bot.id && !IGNORED_TYPES.has(e.typeId))
                .map((e) => ({ e, d: dist(bot.location, e.location) }))
                .sort((a, b) => a.d - b.d)
                .slice(0, 20);
            if (!list.length) throw new Error(`No entities within ${ENTITY_RANGE} blocks of ${bot.name}.`);
            c.cache[i] = list.map((x) => x.e);
            return [{
                type: 'dropdown',
                label: s.label ?? 'Target',
                options: list.map(({ e, d }) =>
                    `${e.typeId === 'minecraft:player' ? e.name : e.typeId.replace('minecraft:', '')} (${d.toFixed(1)}m)`),
            }];
        },
        read: (v, s, c, i) => c.cache[i][v[0]],
    },

    // dropdown of [label, value] pairs
    choice: {
        fields: (s) => [{ type: 'dropdown', label: s.label, options: s.choices.map(([label]) => label), defaultValue: 0 }],
        read: (v, s) => s.choices[v[0]][1],
    },

    // item id + amount -> ItemStack
    item: {
        fields: (s) => [
            { type: 'textField', label: `${s.label ?? 'Item'} id`, placeholder: 'minecraft:diamond', defaultValue: 'minecraft:diamond' },
            { type: 'slider', label: 'Amount', min: 1, max: 64, step: 1, defaultValue: 1 },
        ],
        read: (v) => new ItemStack(withNamespace(String(v[0]).trim()), v[1]),
    },

    toggle: {
        fields: (s) => [{ type: 'toggle', label: s.label, defaultValue: s.default ?? false }],
        read: (v) => v[0],
    },

    text: {
        fields: (s) => [{ type: 'textField', label: s.label, placeholder: s.placeholder ?? '', defaultValue: '' }],
        read: (v, s) => {
            const t = String(v[0]);
            if (t.trim() === '') throw new Error(`${s.label} can't be empty`);
            return t;
        },
    },

    // MoveToOptions { faceTarget, speed }
    moveOpts: {
        fields: () => [
            { type: 'toggle', label: 'Face target while moving', defaultValue: false },
            { type: 'slider', label: 'Speed (0-10 = 0.0-1.0)', min: 0, max: 10, step: 1, defaultValue: 10 },
        ],
        read: (v) => ({ faceTarget: v[0], speed: v[1] / 10 }),
    },
};

/* ---------------------------------------------------------------------- *
 *  Shared parameter specs
 * ---------------------------------------------------------------------- */

const vec = (label, o = {}) => ({ type: 'vec3', label, ...o });
const SPEED = { type: 'speed', label: 'Speed' };
const ENTITY = { type: 'entity', label: 'Target' };
const ITEM = { type: 'item', label: 'Item' };

const DIRECTION = {
    type: 'choice', label: 'Direction',
    choices: [['Up', 'Up'], ['Down', 'Down'], ['North', 'North'], ['South', 'South'], ['East', 'East'], ['West', 'West']],
};

const LOOK = {
    type: 'choice', label: 'Look duration',
    choices: [['Until move', 'UntilMove'], ['Instant', 'Instant'], ['Continuous', 'Continuous']],
};

const ARM_SIZE = { type: 'choice', label: 'Arm size', choices: [['Wide', 'Wide'], ['Slim', 'Slim']] };

const SKIN_TONE = {
    type: 'choice', label: 'Skin tone',
    choices: [
        ['Keep current', undefined],
        ['Tone 1 (lightest)', { red: 0.96, green: 0.84, blue: 0.72 }],
        ['Tone 2', { red: 0.89, green: 0.72, blue: 0.58 }],
        ['Tone 3', { red: 0.78, green: 0.58, blue: 0.42 }],
        ['Tone 4', { red: 0.62, green: 0.43, blue: 0.30 }],
        ['Tone 5', { red: 0.45, green: 0.30, blue: 0.20 }],
        ['Tone 6 (darkest)', { red: 0.30, green: 0.20, blue: 0.14 }],
    ],
};

/* ---------------------------------------------------------------------- *
 *  Functions: every SimulatedPlayer method, grouped
 *  action = { label, params?, run(bot, args, ctx), ends? }
 * ---------------------------------------------------------------------- */

const CATEGORIES = [
    {
        name: 'Movement',
        subs: [
            {
                name: 'Walk',
                actions: [
                    {
                        label: 'move',
                        params: [{ type: 'axis', label: 'West  <->  East' }, { type: 'axis', label: 'North  <->  South' }, SPEED],
                        run: (b, [westEast, northSouth, speed]) => b.move(westEast, northSouth, speed),
                    },
                    {
                        label: 'moveRelative',
                        params: [{ type: 'axis', label: 'Left  <->  Right' }, { type: 'axis', label: 'Back  <->  Forward' }, SPEED],
                        run: (b, [leftRight, backForward, speed]) => b.moveRelative(leftRight, backForward, speed),
                    },
                ],
            },
            {
                name: 'Move To (straight line)',
                actions: [
                    {
                        label: 'moveToBlock',
                        params: [vec('Block', { block: true }), { type: 'moveOpts' }],
                        run: (b, [loc, opts]) => b.moveToBlock(loc, opts),
                    },
                    {
                        label: 'moveToLocation',
                        params: [vec('Location'), { type: 'moveOpts' }],
                        run: (b, [loc, opts]) => b.moveToLocation(loc, opts),
                    },
                ],
            },
            {
                name: 'Navigate (pathfinding)',
                actions: [
                    {
                        label: 'navigateToBlock',
                        params: [vec('Block', { block: true }), SPEED],
                        run: (b, [loc, speed]) => b.navigateToBlock(loc, speed),
                    },
                    {
                        label: 'navigateToEntity',
                        params: [ENTITY, SPEED],
                        run: (b, [entity, speed]) => b.navigateToEntity(entity, speed),
                    },
                    {
                        label: 'navigateToLocation',
                        params: [vec('Location'), SPEED],
                        run: (b, [loc, speed]) => b.navigateToLocation(loc, speed),
                    },
                    {
                        label: 'navigateToLocations',
                        params: [{ type: 'vec3list', label: 'Route' }, SPEED],
                        run: (b, [locs, speed]) => b.navigateToLocations(locs, speed),
                    },
                ],
            },
            {
                name: 'Look & Rotate',
                actions: [
                    {
                        label: 'lookAtBlock',
                        params: [vec('Block', { block: true }), LOOK],
                        run: (b, [loc, dur]) => b.lookAtBlock(loc, dur),
                    },
                    {
                        label: 'lookAtEntity',
                        params: [ENTITY, LOOK],
                        run: (b, [entity, dur]) => b.lookAtEntity(entity, dur),
                    },
                    {
                        label: 'lookAtLocation',
                        params: [vec('Location'), LOOK],
                        run: (b, [loc, dur]) => b.lookAtLocation(loc, dur),
                    },
                    {
                        label: 'rotateBody',
                        params: [{ type: 'angle', label: 'Turn by' }],
                        run: (b, [deg]) => b.rotateBody(deg),
                    },
                    {
                        label: 'setBodyRotation',
                        params: [{ type: 'angle', label: 'Face angle' }],
                        run: (b, [deg]) => b.setBodyRotation(deg),
                    },
                ],
            },
            {
                name: 'Jump, Fly, Glide & Swim',
                actions: [
                    { label: 'jump', run: (b) => b.jump() },
                    { label: 'fly', run: (b) => b.fly() },
                    { label: 'stopFlying', run: (b) => b.stopFlying() },
                    { label: 'glide', run: (b) => b.glide() },
                    { label: 'stopGliding', run: (b) => b.stopGliding() },
                    { label: 'swim', run: (b) => b.swim() },
                    { label: 'stopSwimming', run: (b) => b.stopSwimming() },
                ],
            },
            {
                name: 'Stop',
                actions: [{ label: 'stopMoving', run: (b) => b.stopMoving() }],
            },
        ],
    },
    {
        name: 'Combat & Interaction',
        subs: [
            {
                name: 'Attack',
                actions: [
                    { label: 'attack', run: (b) => b.attack() },
                    { label: 'attackEntity', params: [ENTITY], run: (b, [entity]) => b.attackEntity(entity) },
                ],
            },
            {
                name: 'Blocks',
                actions: [
                    {
                        label: 'breakBlock',
                        params: [vec('Block', { solid: true }), DIRECTION],
                        run: (b, [loc, dir]) => b.breakBlock(loc, dir),
                    },
                    { label: 'stopBreakingBlock', run: (b) => b.stopBreakingBlock() },
                    {
                        label: 'interactWithBlock',
                        params: [vec('Block', { solid: true }), DIRECTION],
                        run: (b, [loc, dir]) => b.interactWithBlock(loc, dir),
                    },
                ],
            },
            {
                name: 'Entities',
                actions: [
                    { label: 'interact', run: (b) => b.interact() },
                    { label: 'interactWithEntity', params: [ENTITY], run: (b, [entity]) => b.interactWithEntity(entity) },
                    { label: 'stopInteracting', run: (b) => b.stopInteracting() },
                ],
            },
            {
                name: 'Building',
                actions: [
                    {
                        label: 'startBuild',
                        params: [{ type: 'slot', label: 'Hotbar slot', min: 0, max: 8 }],
                        run: (b, [slot]) => b.startBuild(slot),
                    },
                    { label: 'stopBuild', run: (b) => b.stopBuild() },
                ],
            },
        ],
    },
    {
        name: 'Items',
        subs: [
            {
                name: 'Give & Set',
                actions: [
                    {
                        label: 'giveItem',
                        params: [ITEM, { type: 'toggle', label: 'Select the slot once given' }],
                        run: (b, [item, select]) => b.giveItem(item, select),
                    },
                    {
                        label: 'setItem',
                        params: [ITEM, { type: 'slot', label: 'Slot (0-35)' }, { type: 'toggle', label: 'Select the slot once set' }],
                        run: (b, [item, slot, select]) => b.setItem(item, slot, select),
                    },
                    { label: 'dropSelectedItem', run: (b) => b.dropSelectedItem() },
                ],
            },
            {
                name: 'Use',
                actions: [
                    { label: 'useItem', params: [ITEM], run: (b, [item]) => b.useItem(item) },
                    {
                        label: 'useItemInSlot',
                        params: [{ type: 'slot', label: 'Slot (0-35)' }],
                        run: (b, [slot]) => b.useItemInSlot(slot),
                    },
                    {
                        label: 'useItemOnBlock',
                        params: [ITEM, vec('Block', { solid: true }), DIRECTION, { type: 'vec3opt', label: 'Face location' }],
                        run: (b, [item, loc, dir, face]) => b.useItemOnBlock(item, loc, dir, face),
                    },
                    {
                        label: 'useItemInSlotOnBlock',
                        params: [{ type: 'slot', label: 'Slot (0-35)' }, vec('Block', { solid: true }), DIRECTION, { type: 'vec3opt', label: 'Face location' }],
                        run: (b, [slot, loc, dir, face]) => b.useItemInSlotOnBlock(slot, loc, dir, face),
                    },
                    { label: 'stopUsingItem', run: (b) => b.stopUsingItem() },
                ],
            },
        ],
    },
    {
        name: 'Chat & Lifecycle',
        subs: [
            {
                name: 'Chat',
                actions: [
                    {
                        label: 'chat',
                        params: [{ type: 'text', label: 'Message', placeholder: 'Hello!' }],
                        run: (b, [message]) => b.chat(message),
                    },
                ],
            },
            {
                name: 'Lifecycle',
                actions: [
                    { label: 'respawn', run: (b) => b.respawn() },
                    { label: 'disconnect', ends: true, run: (b) => b.disconnect() },
                ],
            },
        ],
    },
    {
        name: 'Appearance',
        subs: [
            {
                name: 'Skin',
                actions: [
                    {
                        label: 'setSkin',
                        params: [ARM_SIZE, SKIN_TONE],
                        // keeps the current persona pieces; only arm size / tone change
                        run: (b, [armSize, tone]) =>
                            b.setSkin({ armSize, skinColor: tone, personaPieces: b.skin?.personaPieces ?? [] }),
                    },
                ],
            },
        ],
    },
];

/* ---------------------------------------------------------------------- *
 *  Running an action: ask for parameters, run, report
 * ---------------------------------------------------------------------- */

/**
* @param {import('@minecraft/server').Player} p
* @param {ArtificialPlayer} bot
* @param {{ params: any[]; label: any; run: (arg0: ArtificialPlayer, arg1: any, arg2: { p: import("@minecraft/server").Player; bot: ArtificialPlayer; cache: {}; }) => any; }} act
*/
async function runAction(p, bot, act) {
    const ctx = { p, bot, cache: {} };
    let args = [];

    if (act.params?.length) {
        const fields = [];
        const sizes = [];

        try {
            act.params.forEach((spec, i) => {
                const f = TYPES[spec.type].fields(spec, ctx, i);
                fields.push(...f);
                sizes.push(f.length);
            });
        } catch (e) {
            p.sendMessage(`§c${act.label}: ${e?.message ?? e}`);
            return;
        }

        const values = await UI.modal(p, act.label, fields);
        if (!values) return; // form closed

        try {
            let at = 0;
            args = act.params.map((spec, i) => {
                const slice = values.slice(at, at + sizes[i]);
                at += sizes[i];
                return TYPES[spec.type].read(slice, spec, ctx, i);
            });
        } catch (e) {
            p.sendMessage(`§c${act.label}: ${e?.message ?? e}`);
            return;
        }
    }

    try {
        const result = await act.run(bot, args, ctx);
        p.sendMessage(`§7[${bot.name}] ${act.label} -> ${fmt(result)}`);
    } catch (e) {
        p.sendMessage(`§c[${bot.name}] ${act.label} failed: ${e?.message ?? e}`);
    }
}

/* ---------------------------------------------------------------------- *
 *  Functions menu (category -> sub-category -> function)
 * ---------------------------------------------------------------------- */

/**
 * @param {import('@minecraft/server').Player} p
 * @param {ArtificialPlayer} bot
 * @param {(p: import('@minecraft/server').Player) => any} back
 */
export async function showFunctions(p, bot, back) {
    if (!alive(p, bot)) return;
    const again = (p) => showFunctions(p, bot, back);

    await UI.action(p, `${bot.name}: Functions`, 'Pick a category:', [
        ...CATEGORIES.map((cat) => ({ text: cat.name, callback: (p) => showCategory(p, bot, cat, again) })),
        { text: 'Back', callback: back },
    ]);
}

/**
* @param {import("@minecraft/server").Player} p
* @param {ArtificialPlayer} bot
* @param {{ name: string; subs: ({ name: string; actions: { label: string; params: { type: string; label: string; }[]; run: (b: any, [westEast, northSouth, speed]: [any, any, any]) => any; }[]; } | { name: string; actions: { label: string; params: ({ type: string; label: any; } | { type: string; })[]; run: (b: any, [loc, opts]: [any, any]) => any; }[]; } | { name: string; actions: ({ label: string; params: { type: string; label: any; }[]; run: (b: any, [loc, dur]: [any, any]) => any; } | { label: string; params: { type: string; label: string; }[]; run: (b: any, [deg]: [any]) => any; })[]; } | { name: string; actions: { label: string; run: (b: any) => any; }[]; })[]; } | { name: string; subs: ({ name: string; actions: ({ label: string; run: (b: any) => any; params?: undefined; } | { label: string; params: { type: string; label: string; }[]; run: (b: any, [entity]: [any]) => any; })[]; } | { name: string; actions: ({ label: string; params: { type: string; label: any; }[]; run: (b: any, [loc, dir]: [any, any]) => any; } | { label: string; run: (b: any) => any; params?: undefined; })[]; })[]; } | { name: string; subs: ({ name: string; actions: ({ label: string; params: { type: string; label: string; }[]; run: (b: any, [item, select]: [any, any]) => any; } | { label: string; params: { type: string; label: string; }[]; run: (b: any, [item, slot, select]: [any, any, any]) => any; } | { label: string; run: (b: any) => any; params?: undefined; })[]; } | { name: string; actions: ({ label: string; params: { type: string; label: string; }[]; run: (b: any, [item]: [any]) => any; } | { label: string; params: { type: string; label: any; }[]; run: (b: any, [item, loc, dir, face]: [any, any, any, any]) => any; } | { label: string; run: (b: any) => any; params?: undefined; })[]; })[]; } | { name: string; subs: ({ name: string; actions: { label: string; params: { type: string; label: string; placeholder: string; }[]; run: (b: any, [message]: [any]) => any; }[]; } | { name: string; actions: ({ label: string; run: (b: any) => any; ends?: undefined; } | { label: string; ends: boolean; run: (b: any) => any; })[]; })[]; }} cat
* @param {(p: any) => Promise<void>} back
*/
async function showCategory(p, bot, cat, back) {
    if (!alive(p, bot)) return;
    const again = (p) => showCategory(p, bot, cat, back);

    await UI.action(p, `${bot.name}: ${cat.name}`, 'Pick a sub-category:', [
        ...cat.subs.map((sub) => ({ text: sub.name, callback: (p) => showSub(p, bot, sub, again) })),
        { text: 'Back', callback: back },
    ]);
}

/**
* @param {any} p
* @param {ArtificialPlayer} bot
* @param {{ name: any; actions: any[]; }} sub
* @param {(p: any) => Promise<void>} back
*/
async function showSub(p, bot, sub, back) {
    if (!alive(p, bot)) return;
    const again = (p) => showSub(p, bot, sub, back);

    await UI.action(p, `${bot.name}: ${sub.name}`, 'Pick a function:', [
        ...sub.actions.map((act) => ({
            text: act.label,
            callback: async (p) => {
                await runAction(p, bot, act);
                if (act.ends) return;     // e.g. disconnect: the bot is gone
                await again(p);
            },
        })),
        { text: 'Back', callback: back },
    ]);
}

/* ---------------------------------------------------------------------- *
 *  Booleans menu
 * ---------------------------------------------------------------------- */

const FLAGS = [
    { key: 'isSprinting', editable: true },
    { key: 'isSneaking', editable: true },
    { key: 'isFlying' },
    { key: 'isGliding' },
    { key: 'isJumping' },
    { key: 'isEmoting' },
    { key: 'isOnGround' },
    { key: 'isInWater' },
    { key: 'isSwimming' },
    { key: 'isSleeping' },
    { key: 'isClimbing' },
    { key: 'isFalling' },
    { key: 'isValid' },
    { key: 'connected' },
];

/**
* @param {ArtificialPlayer} bot
* @param {string} key
*/
function readFlag(bot, key) {
    try {
        const v = bot[key];
        if (v === true) return '§atrue';
        if (v === false) return '§cfalse';
        return `§e${v}`;
    } catch {
        return '§8unavailable';
    }
}

/**
 * @param {import('@minecraft/server').Player} p
 * @param {ArtificialPlayer} bot
 * @param {(p: import('@minecraft/server').Player) => any} back
 */
export async function showBooleans(p, bot, back) {
    if (!alive(p, bot)) return;
    const again = (p) => showBooleans(p, bot, back);

    const lines = FLAGS.map((f) => `§7${f.key}: ${readFlag(bot, f.key)}`).join('\n');

    await UI.action(
        p,
        `${bot.name}: Booleans`,
        `§7Green = true, red = false, dark gray = unavailable right now.\n\n${lines}`,
        [
            ...FLAGS.filter((f) => f.editable).map((f) => ({
                text: `Toggle ${f.key}`,
                callback: async (p) => {
                    try {
                        bot[f.key] = !bot[f.key];
                    } catch (e) {
                        p.sendMessage(`§c${f.key}: ${e?.message ?? e}`);
                    }
                    await again(p);
                },
            })),
            { text: 'Refresh', callback: again },
            { text: 'Back', callback: back },
        ]
    );
}