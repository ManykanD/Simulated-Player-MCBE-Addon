import { world, GameMode, system } from "@minecraft/server";

// The brain and the path helpers read a global `overworld` dimension. Resolve it
// lazily so nothing touches the world before it has finished loading (early
// execution mode forbids world access while scripts are still starting up).
if (typeof globalThis !== "undefined" && !("overworld" in globalThis)) {
    Object.defineProperty(globalThis, "overworld", {
        configurable: true,
        enumerable: false,
        get: () => world.getDimension("overworld")
    });
}
import UI from "./library/UI.js";
import { ArtificialPlayer } from "./classes/ArtificialPlayer.js";
import { showBooleans, showFunctions } from "./menus/BotMenus.js";
import { openBotInventory, getFollowerBot, hasInventoryFollower } from './library/BotInventoryViewer.js';
import { showBrainMenu } from "./menus/BrainMenu.js";
import Grid from "./library/Grid.js";
import { enableAutoHarvest } from "./library/PersonaAlt.js";
import { EntityStore } from "./store/EntityStore.js";
import MobComponentManager from "./mob-components/MobComponentManager.js";
import { setShowPathNodes } from "./player-brain/procedures/PathToNodeProcedure.js";
import BedHelper from "./helpers/BedHelper.js";
import { setHome } from "./player-brain/support/simulated/HomeMarker.js";

enableAutoHarvest();
EntityStore.init();
MobComponentManager.init();
let showPathNodes = true;

// Entity#getMobComponent is installed by MobComponentManager using AI Players' lookup pattern.

// Port of AI Players' EnemyManager: tag hostile-family entities so the brain's
// combat targeting can use the tag system instead of guessing by exclusion.
import EnemyManager from "./enemy/EnemyManager.js";
EnemyManager.init();

/** Bumped with every fix so the content log shows which build is running. */
const BUILD = '1.2.14-spui-bridge-place-and-follower-lag';
system.run(() => {
    try {
        console.warn(`[Simulated Player] build ${BUILD} loaded`);
    } catch { /* logging is optional */ }
    // Like AI Players' NodeComponent (spui:initialized), despawn path node
    // entities left behind by a previous script run — they have no owner anymore.
    try {
        for (const dim of [world.getDimension("overworld"), world.getDimension("nether"), world.getDimension("the_end")]) {
            for (const node of dim.getEntities({ type: "spui:node" })) node.remove();
        }
    } catch { /* dimensions may not be ready yet */ }
});

// NOTE: each brain ticks itself once per game tick, like AI Players'
// BigBrainComponent (StateComponent -> AbstractMobComponent process loop).
// There is deliberately no second driver here: two loops ticking the same brain
// would double every action.

// [label shown in the dropdown, GameMode value]
const MODES = [
    ['Survival', GameMode.Survival],
    ['Creative', GameMode.Creative],
    ['Adventure', GameMode.Adventure],
    ['Spectator', GameMode.Spectator],
];

/** Bots that are still connected and valid. */
const liveBots = () => ArtificialPlayer.getAll().filter((bot) => bot && bot.isValid);

/**
* @param {import('@minecraft/server').Player} player
*/
async function createPlayerFlow(player) {
    const values = await UI.modal(player, 'Create a Simulated Player', [
        { type: 'textField', label: 'Name', placeholder: 'Simulated Player' },
        { type: 'dropdown', label: 'Game mode', options: MODES.map(([label]) => label), defaultValue: 0 },
        { type: 'toggle', label: 'Random skin', defaultValue: true },
        { type: 'toggle', label: 'Autonomous brain (feeds and defends itself)', defaultValue: true },
    ]);
    if (!values) return; // form was closed

    const [name, modeIndex, randomSkin, autonomy] = values;

    try {
        const bot = new ArtificialPlayer({
            name,
            mode: MODES[modeIndex][1],
            location: { dimension: player.dimension, ...player.location },
            owner: player,
            randomSkin,
            autonomy
        });
        player.sendMessage(
            autonomy
                ? `§aCreated ${bot.name} §7— brain attached, it will look after itself.`
                : `§aCreated ${bot.name} §7— puppet mode, use the menus to command it.`
        );
    } catch (err) {
        player.sendMessage(`§cCouldn't create the player: ${err.message}`);
    }
}

/**
* @param {import('@minecraft/server').Player} p
* @param {ArtificialPlayer} bot
*/
async function showExtraOptions(p, bot) {
    await UI.action(
        p,
        `${bot.name} Extra Options`,
        'The simulated players extra options:',
        [
            {
                text: 'Reroll Skin',
                callback: async (p) => {
                    const ok = bot.randomizeSkin();
                        p.sendMessage(ok
                            ? `§a${bot.name}'s skin reroll was applied or queued until skin data is ready.`
                            : `§cCouldn't change ${bot.name}'s skin.`);
                    await showExtraOptions(p, bot);
                }
            },
            {
                text: 'Show Inventory',
                callback: (p) => {
                    if (!openBotInventory(p, bot)) {
                        p.sendMessage('§cCouldn\'t prepare the inventory follower. Check the content log.');
                    }
                }
            },
            {
                text: 'Brain Config (routines)',
                callback: (p) => showBrainMenu(p, bot, (p) => { })
            },
            {
                text: `Auto jump (this bot): ${bot.autoJump ? '§aON' : '§cOFF'}${bot.hasOwnAutoJump ? ' §7(own setting)' : ' §8(global)'}`,
                callback: async (p) => {
                    bot.autoJump = !bot.autoJump;
                    p.sendMessage(bot.autoJump
                        ? `§a${bot.name} will now hop over one-block steps.`
                        : `§e${bot.name} will walk into walls instead of hopping (auto jump off).`);
                    await showExtraOptions(p, bot);
                }
            },
            {
                text: 'Sort inventory',
                callback: (p) => {
                    const moved = bot.sortInventory();
                    p.sendMessage(moved > 0 ? `§aSorted ${moved} inventory slot(s).` : '§7Inventory was already tidy.');
                    void showExtraOptions(p, bot);
                }
            },
            {
                text: !bot.hasBrain
                    ? 'Autonomy (brain): §cOFF §7(puppet mode)'
                    : `Autonomy (brain): ${bot.brain.isAutonomous ? '§aON' : '§cOFF'}`,
                callback: async (p) => {
                    try {
                        if (!bot.hasBrain) {
                            bot.attachBrain({ owner: p });
                            bot.brain.setAutonomous(true);
                            p.sendMessage(`§a${bot.name} now has a thinking brain (Autonomy ON).`);
                        } else {
                            const nowOn = !bot.brain.isAutonomous;
                            bot.brain.setAutonomous(nowOn);
                            p.sendMessage(nowOn
                                ? `§a${bot.name} is thinking for itself again.`
                                : `§e${bot.name} brain paused: only the menus will move it now.`);
                        }
                    } catch (e) {
                        p.sendMessage(`§c${e?.message ?? e}`);
                    }
                    await showExtraOptions(p, bot);
                }
            },
            {
                text: 'Back',
                callback: (p) => manageBotOptions(p, bot)
            }
        ]
    )
}

/**
* @param {import('@minecraft/server').Player} p
* @param {ArtificialPlayer} bot
*/
async function manageBotOptions(p, bot) {
    // Validate that the wrapper is still valid (isValid is a getter, not a method)
    if (!bot || !bot.isValid) {
        p.sendMessage("§cThis simulated player is no longer available.");
        return;
    }

    const back = (p) => manageBotOptions(p, bot);

    await UI.action(
        p,
        `Manage ${bot.name}`,
        'Manage your Simulated Player (all of these are from the docs minus Reroll Skin):',
        [
            { text: 'Booleans', callback: (p) => showBooleans(p, bot, back) },
            { text: 'Functions', callback: (p) => showFunctions(p, bot, back) },
            { text: 'Extra', callback: (p) => showExtraOptions(p, bot) },
            { text: 'Back', callback: panelFlow }
        ]
    )
}

const SIMULATION_DISTANCE_DESCRIPTION = 'How far Simulated Players look for path steps: 4, 6, or 8 chunks in each direction (1 chunk = 16 blocks). Larger values search more blocks and can cost more tick time. This does not change the world simulation distance.';

/**
* @param {import('@minecraft/server').Player} p
*/
async function simulationDistanceFlow(p) {
    await UI.action(
        p,
        'Simulation distance',
        SIMULATION_DISTANCE_DESCRIPTION,
        [
            ...Grid.SIMULATION_DISTANCE_OPTIONS.map((chunks) => ({
                text: `${Grid.simulationDistanceChunks === chunks ? '§a' : '§f'}${chunks} chunks §7(${chunks * 16} blocks)`,
                callback: async (player) => {
                    Grid.simulationDistanceChunks = chunks;
                    player.sendMessage(`§aSimulation distance set to ${chunks} chunks (${chunks * 16} blocks).`);
                    await publicFeaturesFlow(player);
                },
            })),
            { text: 'Back', callback: publicFeaturesFlow },
        ],
    );
}

const TELEPORT_ENTITY_RANGE = 48;
const TELEPORT_IGNORED_ENTITIES = new Set(['minecraft:item', 'minecraft:xp_orb']);

async function teleportTargetFlow(p, bot, back = publicFeaturesFlow) {
    if (!bot?.isValid) {
        p.sendMessage('§cThis simulated player is no longer available.');
        await back(p);
        return;
    }
    await UI.action(p, `Teleport ${bot.name}`, 'Choose where to send this simulated player:', [
        {
            text: 'To me',
            callback: async (player) => {
                try {
                    bot.teleport({ type: 'Player', player });
                    player.sendMessage(`§aTeleported ${bot.name} to you.`);
                } catch (e) {
                    player.sendMessage(`§cTeleport failed: ${e?.message ?? e}`);
                }
                await back(player);
            }
        },
        {
            text: 'To an entity...',
            callback: async (player) => {
                let list = [];
                try {
                    list = player.dimension.getEntities({
                        location: player.location,
                        maxDistance: TELEPORT_ENTITY_RANGE
                    })
                        .filter((e) => e?.isValid && e.id !== player.id && e.id !== bot.id && !TELEPORT_IGNORED_ENTITIES.has(e.typeId))
                        .map((e) => {
                            const dx = e.location.x - player.location.x;
                            const dy = e.location.y - player.location.y;
                            const dz = e.location.z - player.location.z;
                            return { e, d: Math.sqrt(dx * dx + dy * dy + dz * dz) };
                        })
                        .sort((a, b) => a.d - b.d)
                        .slice(0, 20);
                } catch { list = []; }
                if (list.length === 0) {
                    player.sendMessage(`§cNo entities within ${TELEPORT_ENTITY_RANGE} blocks.`);
                    await teleportTargetFlow(player, bot, back);
                    return;
                }
                const values = await UI.modal(player, `Teleport ${bot.name} to an entity`, [
                    {
                        type: 'dropdown',
                        label: 'Target entity',
                        options: list.map(({ e, d }) =>
                            `${e.typeId === 'minecraft:player' ? (e.name ?? 'player') : e.typeId.replace('minecraft:', '')} (${d.toFixed(1)}m)`),
                        defaultValue: 0
                    }
                ]);
                if (!values) {
                    await teleportTargetFlow(player, bot, back);
                    return;
                }
                const target = list[values[0]]?.e;
                if (!target?.isValid) {
                    player.sendMessage('§cThat entity is no longer there.');
                    await back(player);
                    return;
                }
                try {
                    bot.teleport({
                        type: 'Location',
                        location: {
                            x: target.location.x,
                            y: target.location.y,
                            z: target.location.z,
                            dimension: target.dimension
                        }
                    });
                    player.sendMessage(`§aTeleported ${bot.name} to ${target.typeId === 'minecraft:player' ? (target.name ?? 'the player') : target.typeId.replace('minecraft:', '')}.`);
                } catch (e) {
                    player.sendMessage(`§cTeleport failed: ${e?.message ?? e}`);
                }
                await back(player);
            }
        },
        {
            text: 'To a location...',
            callback: async (player) => {
                const loc = player.location;
                const values = await UI.modal(player, `Teleport ${bot.name} to a location`, [
                    { type: 'textField', label: 'X', placeholder: 'X', defaultValue: String(Math.round(loc.x * 10) / 10) },
                    { type: 'textField', label: 'Y', placeholder: 'Y', defaultValue: String(Math.round(loc.y * 10) / 10) },
                    { type: 'textField', label: 'Z', placeholder: 'Z', defaultValue: String(Math.round(loc.z * 10) / 10) }
                ]);
                if (!values) {
                    await teleportTargetFlow(player, bot, back);
                    return;
                }
                const [x, y, z] = values.map((v) => Number(String(v).trim()));
                if (![x, y, z].every(Number.isFinite)) {
                    player.sendMessage('§cUse numbers for X, Y and Z.');
                    await teleportTargetFlow(player, bot, back);
                    return;
                }
                try {
                    bot.teleport({
                        type: 'Location',
                        location: { x, y, z, dimension: player.dimension }
                    });
                    player.sendMessage(`§aTeleported ${bot.name} to ${x}, ${y}, ${z}.`);
                } catch (e) {
                    player.sendMessage(`§cTeleport failed: ${e?.message ?? e}`);
                }
                await back(player);
            }
        },
        { text: 'Back', callback: (player) => teleportFlow(player, back) }
    ]);
}

async function teleportFlow(p, back = publicFeaturesFlow) {
    const bots = liveBots();
    if (bots.length === 0) {
        p.sendMessage('§cThere are no active simulated players right now.');
        await back(p);
        return;
    }
    await UI.action(p, 'Teleport Simulated Players', 'Choose a simulated player, or send every bot to you:', [
        ...bots.map((bot) => ({
            text: `${bot.name} (${bot.dimension.id.split(':')[1]})`,
            callback: (player) => teleportTargetFlow(player, bot, back)
        })),
        {
            text: 'Teleport all to me',
            callback: async (player) => {
                let moved = 0;
                for (const bot of liveBots()) {
                    try {
                        bot.teleport({ type: 'Player', player });
                        moved++;
                    } catch { /* skip a bot that is gone */ }
                }
                player.sendMessage(`§aTeleported ${moved} simulated player(s) to you.`);
                await back(player);
            }
        },
        { text: 'Back', callback: back }
    ]);
}

async function publicExtraFlow(p) {
    await UI.action(
        p,
        "Simulated Player's Extra",
        "Actions for every simulated player:",
        [
            {
                text: 'Reroll all simulated players',
                callback: async (player) => {
                    const bots = liveBots();
                    if (bots.length === 0) {
                        player.sendMessage('§cThere are no active simulated players right now.');
                        await publicExtraFlow(player);
                        return;
                    }
                    let rolled = 0;
                    for (const bot of bots) {
                        try { if (bot.randomizeSkin()) rolled++; } catch { /* next bot */ }
                    }
                    player.sendMessage(`§aRerolled ${rolled}/${bots.length} simulated player skin(s).`);
                    await publicExtraFlow(player);
                },
            },
            {
                text: 'Teleport simulated players',
                callback: (player) => teleportFlow(player, publicExtraFlow),
            },
            {
                text: 'Brain configuration',
                callback: (player) => brainOverviewFlow(player, publicExtraFlow),
            },
            { text: 'Back', callback: publicFeaturesFlow },
        ],
    );
}

async function viewerBlockFlow(p) {
    const bots = liveBots();
    if (bots.length === 0) {
        p.sendMessage('§cThere are no active simulated players right now.');
        return;
    }
    const sorted = bots.slice().sort((a, b) => {
        try {
            return distanceSq(p.location, a.location) - distanceSq(p.location, b.location);
        } catch { return 0; }
    });
    if (sorted.length === 1) {
        if (!openBotInventory(p, sorted[0])) {
            p.sendMessage('§cCouldn\'t prepare the inventory follower. Check the content log.');
        }
        return;
    }
    await UI.action(p, 'Inventory Viewer', 'Choose a simulated player to view:', [
        ...sorted.map((bot) => ({
            text: `${bot.name} (${bot.dimension.id.split(':')[1]})`,
            callback: (player) => {
                if (!openBotInventory(player, bot)) {
                    player.sendMessage('§cCouldn\'t prepare the inventory follower. Check the content log.');
                }
            },
        })),
    ]);
}

function distanceSq(a, b) {
    const dx = (a?.x ?? 0) - (b?.x ?? 0);
    const dy = (a?.y ?? 0) - (b?.y ?? 0);
    const dz = (a?.z ?? 0) - (b?.z ?? 0);
    return dx * dx + dy * dy + dz * dz;
}

async function publicFeaturesFlow(p) {
    const show = (player) => publicFeaturesFlow(player);

    await UI.action(
        p,
        "Public Features",
        "Shared settings for simulated players:",
        [
            {
                text: `Auto respawn: ${ArtificialPlayer.features.autoRespawn ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    ArtificialPlayer.features.autoRespawn = !ArtificialPlayer.features.autoRespawn;
                    await show(player);
                },
            },
            {
                text: `Respawn delay: ${ArtificialPlayer.features.autoRespawnDelay} ticks`,
                callback: async (player) => {
                    const values = await UI.modal(player, "Respawn Delay", [
                        { type: "slider", label: "Delay (ticks)", min: 1, max: 200, step: 1, defaultValue: ArtificialPlayer.features.autoRespawnDelay },
                    ]);
                    if (values) ArtificialPlayer.features.autoRespawnDelay = values[0];
                    await show(player);
                },
            },
            {
                text: `Auto jump (all): ${ArtificialPlayer.features.autoJump ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    ArtificialPlayer.setAutoJumpAll(!ArtificialPlayer.features.autoJump);
                    await show(player);
                },
            },
            {
                text: "Simulated Player's Extra §7(Reroll all, Teleport all, Brain config)",
                callback: publicExtraFlow,
            },
            {
                text: `Simulation distance: §f${Grid.simulationDistanceChunks} chunks §7(${Grid.simulationDistanceChunks * 16} blocks)`,
                callback: simulationDistanceFlow,
            },
            {
                text: `Show path nodes: ${showPathNodes ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    showPathNodes = !showPathNodes;
                    setShowPathNodes(showPathNodes);
                    let changed = 0;
                    for (const dim of [world.getDimension("overworld"), world.getDimension("nether"), world.getDimension("the_end")]) {
                        try {
                            for (const node of dim.getEntities({ type: "spui:node" })) {
                                if (!node.isValid) continue;
                                node.triggerEvent(showPathNodes ? "spui:show" : "spui:hide");
                                changed++;
                            }
                        } catch {}
                    }
                    player.sendMessage(`§7Path nodes ${showPathNodes ? '§ashown' : '§chidden'}§7 (${changed} updated).`);
                    await show(player);
                },
            },
            { text: "Back", callback: panelFlow },
        ],
    );
}

/**
* @param {import("@minecraft/server").Player} p
*/
async function selectPlayerFlow(p, page = 0) {
    const validBots = liveBots();

    if (validBots.length === 0) {
        p.sendMessage("§cThere are no active simulated players right now.");
        return;
    }

    const pageSize = 3;
    const pageCount = Math.ceil(validBots.length / pageSize);
    const currentPage = Math.min(Math.max(page, 0), pageCount - 1);
    const pageBots = validBots.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
    const botButtons = pageBots.map(bot => ({
        text: `${bot.name} (${bot.dimension.id.split(':')[1]})`,
        callback: (p) => manageBotOptions(p, bot)
    }));
    if (currentPage > 0) {
        botButtons.push({ text: 'Previous page', callback: (p) => selectPlayerFlow(p, currentPage - 1) });
    }
    if (currentPage < pageCount - 1) {
        botButtons.push({ text: 'Next page', callback: (p) => selectPlayerFlow(p, currentPage + 1) });
    }
    botButtons.push({ text: 'Back', callback: panelFlow });

    await UI.action(
        p,
        `Select Simulated Player (${currentPage + 1}/${pageCount})`,
        'Choose an active Simulated Player that is currently in the instance:',
        botButtons
    );
}

/**
* @param {import("@minecraft/server").Player} p
*/
async function disconnectBotFlow(p) {
    const validBots = liveBots();

    if (validBots.length === 0) {
        p.sendMessage("§cThere are no active simulated players right now.");
        return;
    }

    const botButtons = validBots.map(bot => ({
        text: `${bot.name} (${bot.dimension.id.split(':')[1]})`,
        callback: (p) => {
            bot.disconnect();
            p.sendMessage(`§7Disconnected ${bot.name}.`);
        }
    }));

    await UI.action(
        p,
        'Disconnect Simulated Player',
        'Choose an active Simulated Player to disconnect from the instance:',
        botButtons
    )
}

/**
* @param {import("@minecraft/server").Player} [p]
*/
async function panelFlow(p) {
    await UI.action(
        p,
        'Simulated Player Panel',
        'The panel for making a Simulated Player.',
        [
            { text: 'Create', callback: createPlayerFlow },
            { text: 'Select', callback: selectPlayerFlow },
            { text: 'Brains', callback: brainOverviewFlow },
            { text: 'Public Features', callback: publicFeaturesFlow },
            { text: 'Disconnect', callback: disconnectBotFlow },
            { text: 'Disconnect All', callback: (p) => ArtificialPlayer.disconnectAll() }
        ]
    );
}

// SPUI Admin Tool: opens the management panel in air, marks beds as home,
// and opens a bot's management screen when used on a Simulated Player.
const ADMIN_TOOL = "spui:admin_tool";
const lastAdminToolInteraction = new Map();

function findHomeMarkerAtBed(dimension, headBlock) {
    const location = {
        x: headBlock.location.x + 0.5,
        y: headBlock.location.y + 0.5,
        z: headBlock.location.z + 0.5
    };
    try {
        return dimension.getEntities({
            type: "spui:home_marker",
            location,
            maxDistance: 0.75
        })[0] ?? null;
    } catch {
        return null;
    }
}

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const player = event.player;
    const block = event.block;
    if (!player?.isValid) return;
    if (block?.typeId === 'spui:inventory_viewer') {
        event.cancel = true;
        system.run(() => {
            if (player.isValid) void viewerBlockFlow(player);
        });
        return;
    }
    if (!BedHelper.isBedType(block?.typeId)) return;

    const isHoldingAdminTool = event.itemStack?.typeId === ADMIN_TOOL;
    const headBlock = BedHelper.getBedHeadBlock(block);
    if (!headBlock) return;

    const existingMarker = findHomeMarkerAtBed(block.dimension, headBlock);
    if (existingMarker?.isValid || isHoldingAdminTool) event.cancel = true;

    if (isHoldingAdminTool) lastAdminToolInteraction.set(player.id, system.currentTick);

    if (existingMarker?.isValid) {
        player.sendMessage("§eThat bed is already marked as the shared home.");
        return;
    }
    if (!isHoldingAdminTool) return;

    system.run(() => {
        if (!player.isValid) return;
        const currentHead = BedHelper.getBedHeadBlock(block);
        if (!currentHead) {
            player.sendMessage("§cCould not find the head half of that bed.");
            return;
        }

        const marker = findHomeMarkerAtBed(block.dimension, currentHead);
        if (marker?.isValid) {
            player.sendMessage("§eThat bed is already marked as the shared home.");
            return;
        }

        const spawn = BedHelper.getHomeSpawnLocation(block.dimension, currentHead.location);
        if (!spawn) {
            player.sendMessage("§cThere is no clear, supported space next to that bed for a home spawn.");
            return;
        }

        try {
            setHome(player.id, currentHead.location, block.dimension);
            for (const bot of liveBots()) {
                if (!bot.hasBrain || bot.brain.isPaused) continue;
                try { bot.setSpawnPoint(spawn); }
                catch (error) { console.warn(`[HomeMarker] could not set ${bot.name}'s spawn point: ${error}`); }
            }
            player.sendMessage("§aShared AI home set.");
        } catch (error) {
            console.warn(`[HomeMarker] could not spawn the shared home marker: ${error}`);
            player.sendMessage("§cCould not create the shared home marker.");
        }
    });
});

const botInteractionHintDone = new Set();

function isLookingAtBot(player, bot) {
    try {
        if (player.dimension?.id !== bot.dimension?.id) return false;
        const eye = player.getHeadLocation();
        const view = player.getViewDirection();
        const target = bot.getHeadLocation ? bot.getHeadLocation() : bot.location;
        const dx = target.x - eye.x;
        const dy = target.y - eye.y;
        const dz = target.z - eye.z;
        const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (length <= 0.01 || length > 8) return false;
        return (dx * view.x + dy * view.y + dz * view.z) / length >= 0.94;
    } catch {
        return false;
    }
}

// Same hint AI Players shows: look at a simulated player and use it to open its inventory.
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        if (!player?.isValid || botInteractionHintDone.has(player.id)) continue;
        try { if (player.hasTag?.('spui:player')) continue; } catch { continue; }
        const bot = liveBots().find((candidate) => candidate?.isValid && isLookingAtBot(player, candidate));
        if (!bot) continue;
        try { player.onScreenDisplay.setActionBar(`§eInteract§r to open §f${bot.name}§r's inventory.`); } catch { /* player left */ }
    }
}, 10);

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const player = event.player;
    if (!player?.isValid) return;

    // The follower entity mirrors a simulated player's inventory. On a normal
    // interaction the game opens the follower's chest screen by itself; here we
    // only handle the Admin Tool menu and the first-use hint.
    const followerBot = getFollowerBot(event.target);
    if (followerBot) {
        if (event.itemStack?.typeId === ADMIN_TOOL) {
            lastAdminToolInteraction.set(player.id, system.currentTick);
            system.run(() => {
                if (player.isValid && followerBot.isValid) void manageBotOptions(player, followerBot);
            });
            return;
        }
        try { if (player.hasTag?.('spui:player')) return; } catch { return; }
        botInteractionHintDone.add(player.id);
        return;
    }

    const bot = ArtificialPlayer.from(event.target);
    if (!bot?.isValid) return;

    if (event.itemStack?.typeId === ADMIN_TOOL) {
        lastAdminToolInteraction.set(player.id, system.currentTick);
        system.run(() => {
            if (player.isValid && bot.isValid) void manageBotOptions(player, bot);
        });
        return;
    }
    try { if (player.hasTag?.('spui:player')) return; } catch { return; }

    botInteractionHintDone.add(player.id);
    // The larger follower hitbox normally takes the click and opens the chest
    // screen directly. If the click lands on the player body and the follower is
    // missing, prepare the follower and tell the player to use Interact.
    if (hasInventoryFollower(bot)) return;
    system.run(() => {
        if (!player.isValid || !bot.isValid) return;
        if (!openBotInventory(player, bot)) {
            player.sendMessage('§cCouldn\'t prepare the inventory follower. Check the content log.');
        }
    });
});

world.afterEvents.itemUse.subscribe(async (event) => {
    if (event.itemStack?.typeId !== ADMIN_TOOL) return;
    const lastInteraction = lastAdminToolInteraction.get(event.source.id);
    if (lastInteraction !== undefined && system.currentTick - lastInteraction <= 1) {
        lastAdminToolInteraction.delete(event.source.id);
        return;
    }
    await panelFlow(event.source);
});

/**
 * One screen showing what every bot is thinking right now.
 * @param {import('@minecraft/server').Player} p
 */
async function brainSelectFlow(p, back = panelFlow) {
    const bots = liveBots();
    if (bots.length === 0) {
        p.sendMessage('§cThere are no active simulated players right now.');
        await brainOverviewFlow(p, back);
        return;
    }
    await UI.action(
        p,
        'Brain Configuration',
        '§7Autonomy turns a brain ON/OFF.\n§7Routine switches only choose which jobs an ON brain may do.',
        [
            ...bots.map((bot) => {
                let status = '§cno brain (puppet mode)';
                if (bot.hasBrain) status = bot.brain.isPaused ? '§cpaused' : '§arunning';
                return {
                    text: `${bot.name}: ${status}`,
                    callback: (player) => showBrainMenu(player, bot, (next) => brainOverviewFlow(next, back))
                };
            }),
            { text: '§7Back', callback: (player) => brainOverviewFlow(player, back) }
        ]
    );
}

async function brainOverviewFlow(p, back = panelFlow) {
    const bots = liveBots();
    if (bots.length === 0) {
        p.sendMessage('§cThere are no active simulated players right now.');
        return;
    }

    const header = `§7Autonomy turns a brain ON/OFF. §fBrain Config §7chooses which routines the brain may use.\n§7Brain tick: §fevery tick §7· §f${bots.length}§7 bot(s)\n`;

    const lines = bots.map((bot) => {
        if (!bot.hasBrain) return `§7${bot.name}: §cno brain (puppet mode)`;
        return `§7${bot.name}: §r${bot.brain.getStatusLine()}`;
    });

    await UI.action(
        p,
        'Simulated Player Brains',
        header + lines.join('\n'),
        [
            { text: 'Refresh', callback: (player) => brainOverviewFlow(player, back) },
            { text: 'Configure one bot...', callback: (player) => brainSelectFlow(player, back) },
            {
                text: 'Autonomy ON/OFF for all brains',
                callback: async (player) => {
                    for (const bot of liveBots()) {
                        if (!bot.hasBrain) continue;
                        bot.brain.togglePause();
                    }
                    player.sendMessage('§7Toggled autonomy for every brain.');
                    await brainOverviewFlow(player, back);
                }
            },
            { text: '§7Back', callback: back }
        ]
    );
}