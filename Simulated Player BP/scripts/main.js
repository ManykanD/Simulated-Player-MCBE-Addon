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
import UI from "./lib/UI.js";
import { SPlayer } from "./classes/SPlayer.js";
import { showBooleans, showFunctions } from "./menus/BotMenus.js";
import { showInventory } from './menus/InventoryMenu.js';
import { showBrainMenu } from "./menus/BrainMenu.js";
import { enableAutoHarvest } from "./lib/PersonaAlt.js";
import { EntityStore } from "./store/EntityStore.js";
import MobComponentManager from "./MobComponents/MobComponentManager.js";
import { setShowPathNodes } from "./PlayerBrain/Procedures/PathToNodeProcedure.js";
import BedHelper from "./helpers/BedHelper.js";
import { setHome } from "./PlayerBrain/Support/Simulated/HomeMarker.js";

enableAutoHarvest();
EntityStore.init();
MobComponentManager.init();
let showPathNodes = true;

// Entity#getMobComponent is installed by MobComponentManager using AI Players' lookup pattern.

// Port of AI Players' EnemyManager: tag hostile-family entities so the brain's
// combat targeting can use the tag system instead of guessing by exclusion.
import EnemyManager from "./Enemy/EnemyManager.js";
EnemyManager.init();

/** Bumped with every fix so the content log shows which build is running. */
const BUILD = '1.2.7-spui-admin-tool';
system.run(() => {
    try {
        console.warn(`[Simulated Player] build ${BUILD} loaded`);
    } catch { /* logging is optional */ }
    // Like AI Players' NodeComponent (simulated:initialized), despawn path node
    // entities left behind by a previous script run — they have no owner anymore.
    try {
        for (const dim of [world.getDimension("overworld"), world.getDimension("nether"), world.getDimension("the_end")]) {
            for (const node of dim.getEntities({ type: "simulated:node" })) node.remove();
            // Cosmetic companions are runtime-owned by live SPlayer wrappers.
            // Remove leftovers from a previous script session before new bots spawn.
            for (const overlay of dim.getEntities({ type: "simulated:cosmetic_overlay" })) overlay.remove();
        }
    } catch { /* dimensions may not be ready yet */ }
});

// NOTE: brains are ticked by SPlayer's own game loop (SPlayer.#startLoop), one
// brain per bot. There is deliberately no second driver here: two loops ticking
// the same brain would double every action.

// [label shown in the dropdown, GameMode value]
const MODES = [
    ['Survival', GameMode.Survival],
    ['Creative', GameMode.Creative],
    ['Adventure', GameMode.Adventure],
    ['Spectator', GameMode.Spectator],
];

/** Bots that are still connected and valid. */
const liveBots = () => SPlayer.getAll().filter((bot) => bot && bot.isValid);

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
        const bot = new SPlayer({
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
* @param {SPlayer} bot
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
                callback: (p) => showInventory(p, bot, (p) => { })
            },
            {
                text: 'Brain Config',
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
                text: 'Autonomy',
                callback: async (p) => {
                    if (!bot.hasBrain) bot.attachBrain({ owner: p });
                    const brain = bot.brain;
                    const nowOn = !brain.isAutonomous;
                    brain.setAutonomous(nowOn);
                    p.sendMessage(nowOn
                        ? `§a${bot.name} is thinking for itself again.`
                        : `§e${bot.name} is paused: only the menus will move it now.`);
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
* @param {SPlayer} bot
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

async function publicFeaturesFlow(p) {
    const show = (player) => publicFeaturesFlow(player);

    await UI.action(
        p,
        "Public Features",
        "Shared settings for simulated players:",
        [
            {
                text: `Auto respawn: ${SPlayer.features.autoRespawn ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    SPlayer.features.autoRespawn = !SPlayer.features.autoRespawn;
                    await show(player);
                },
            },
            {
                text: `Respawn delay: ${SPlayer.features.autoRespawnDelay} ticks`,
                callback: async (player) => {
                    const values = await UI.modal(player, "Respawn Delay", [
                        { type: "slider", label: "Delay (ticks)", min: 1, max: 200, step: 1, defaultValue: SPlayer.features.autoRespawnDelay },
                    ]);
                    if (values) SPlayer.features.autoRespawnDelay = values[0];
                    await show(player);
                },
            },
            {
                text: `Auto jump (all): ${SPlayer.features.autoJump ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    SPlayer.setAutoJumpAll(!SPlayer.features.autoJump);
                    await show(player);
                },
            },
                        {
                text: `Show path nodes: ${showPathNodes ? '§aON' : '§cOFF'}`,
                callback: async (player) => {
                    showPathNodes = !showPathNodes;
                    setShowPathNodes(showPathNodes);
                    let changed = 0;
                    for (const dim of [world.getDimension("overworld"), world.getDimension("nether"), world.getDimension("the_end")]) {
                        try {
                            for (const node of dim.getEntities({ type: "simulated:node" })) {
                                if (!node.isValid) continue;
                                node.triggerEvent(showPathNodes ? "simulated:show" : "simulated:hide");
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
            { text: 'Disconnect All', callback: (p) => SPlayer.disconnectAll() }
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
            type: "simulated:home_marker",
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
    if (!player?.isValid || event.itemStack?.typeId !== ADMIN_TOOL || !BedHelper.isBedType(block?.typeId)) return;

    // Only the admin tool should suppress normal bed interaction. In particular,
    // a marked home bed must remain usable for sleeping with an empty hand.
    event.cancel = true;
    lastAdminToolInteraction.set(player.id, system.currentTick);

    const headBlock = BedHelper.getBedHeadBlock(block);
    if (!headBlock) {
        system.run(() => {
            if (player.isValid) player.sendMessage("§cCould not find the head half of that bed.");
        });
        return;
    }

    const existingMarker = findHomeMarkerAtBed(block.dimension, headBlock);
    if (existingMarker?.isValid) {
        player.sendMessage("§eThat bed is already marked as the shared home.");
        return;
    }

    // Before-events cannot spawn entities; defer marker creation and spawn checks.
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

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    const player = event.player;
    if (!player?.isValid || event.itemStack?.typeId !== ADMIN_TOOL) return;
    const bot = SPlayer.from(event.target);
    if (!bot?.isValid) return;

    // Prevent the tool's normal item-use handler and default entity interaction.
    event.cancel = true;
    lastAdminToolInteraction.set(player.id, system.currentTick);
    system.run(() => {
        if (player.isValid && bot.isValid) void manageBotOptions(player, bot);
    });
});

world.afterEvents.itemUse.subscribe(async (event) => {
    if (event.itemStack?.typeId !== ADMIN_TOOL) return;
    const lastInteraction = lastAdminToolInteraction.get(event.source.id);
    if (lastInteraction !== undefined) {
        lastAdminToolInteraction.delete(event.source.id);
        if (system.currentTick - lastInteraction <= 1) return;
    }
    await panelFlow(event.source);
});

/**
 * One screen showing what every bot is thinking right now.
 * @param {import('@minecraft/server').Player} p
 */
async function brainOverviewFlow(p) {
    const bots = liveBots();
    if (bots.length === 0) {
        p.sendMessage('§cThere are no active simulated players right now.');
        return;
    }

    const stats = SPlayer.getBrainStats();
    const header = `§7Brain tick: §f${stats.interval} tick(s) per bot §7· ~${stats.avgMs.toFixed(1)}ms/bot · §f${stats.bots}§7 bot(s)\n`;

    const lines = bots.map((bot) => {
        if (!bot.hasBrain) return `§7${bot.name}: §cno brain (puppet mode)`;
        return `§7${bot.name}: §r${bot.brain.getStatusLine()}`;
    });

    await UI.action(
        p,
        'Simulated Player Brains',
        header + lines.join('\n'),
        [
            { text: 'Refresh', callback: (p) => brainOverviewFlow(p) },
            {
                text: 'Pause / resume all',
                callback: async (p) => {
                    for (const bot of liveBots()) {
                        if (!bot.hasBrain) continue;
                        bot.brain.togglePause();
                    }
                    p.sendMessage('§7Toggled every brain.');
                    await brainOverviewFlow(p);
                }
            },
            { text: '§7Back', callback: panelFlow }
        ]
    );
}