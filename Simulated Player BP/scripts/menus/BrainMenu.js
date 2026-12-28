// BrainMenu.js — in-game controls for the brain attached to a simulated player.
//
// The menu talks to PlayerBrainComponent, which owns RootState.
// routine list, the utility scores and the status line, so this file never has
// to know how the state tree is put together.
import UI from '../library/UI.js';

/** @typedef {import('../classes/ArtificialPlayer.js').ArtificialPlayer} ArtificialPlayer */
/** @typedef {import('../player-brain/PlayerBrainComponent.js').PlayerBrainComponent} Brain */

const alive = (p, bot) => {
    if (bot?.isValid) return true;
    p.sendMessage('§cThis simulated player is no longer available.');
    return false;
};

/** "routine:equip_armor" -> "Equip armor" */
const label = (identifier) => {
    const short = String(identifier).replace(/^routine:/, '').replace(/_/g, ' ');
    return short.charAt(0).toUpperCase() + short.slice(1);
};

const percent = (value) => (typeof value === 'number' ? `${Math.round(value * 100)}%` : 'n/a');

/**
 * Main brain screen: one row per routine, plus status and housekeeping.
 * @param {import('@minecraft/server').Player} p
 * @param {ArtificialPlayer} bot
 * @param {(p: any) => void} back
 */
export async function showBrainMenu(p, bot, back) {
    if (!alive(p, bot)) return;

    // Brain Config must not silently start a puppet-mode bot. Only an existing
    // brain can be configured; Autonomy is the ON/OFF switch for the brain.
    if (!bot.hasBrain) {
        await UI.action(
            p,
            `${bot.name} — Brain`,
            '§eThis simulated player has no brain right now (puppet mode).\n§7Autonomy turns the brain ON or OFF. Brain Config only chooses which routines an ON brain may use.',
            [
                {
                    text: 'Turn Autonomy ON (start brain)',
                    callback: async (p) => {
                        try {
                            bot.attachBrain({ owner: p });
                            bot.brain.setAutonomous(true);
                            p.sendMessage(`§a${bot.name} is thinking now.`);
                            await showBrainMenu(p, bot, back);
                        } catch (e) {
                            p.sendMessage(`§cCould not start the brain: ${e?.message ?? e}`);
                        }
                    },
                },
                { text: 'Back', callback: back },
            ],
        );
        return;
    }

    let brain;
    try {
        brain = bot.brain;
    } catch (e) {
        p.sendMessage(`§cCould not start the brain: ${e.message}`);
        return;
    }

    const buttons = brain.toggles.list().map(({ identifier, label: name, enabled, manual }) => ({
        text: `${enabled ? '§a[ON]§r' : '§c[OFF]§r'} ${name}${manual ? ' §7(manual)' : ''}`,
        callback: async (p) => {
            brain.toggles.toggle(identifier);
            brain.toggles.save();
            p.sendMessage(`§7${name}: ${brain.toggles.isEnabled(identifier) ? '§aON' : '§cOFF'}`);
            await showBrainMenu(p, bot, back);
        },
    }));

    buttons.push(
        {
            text: 'Status',
            callback: async (p) => {
                showStatus(p, bot, brain);
                await showBrainMenu(p, bot, back);
            },
        },
        {
            text: 'Current routine',
            callback: async (p) => {
                p.sendMessage(`§6${bot.name} §7is running §f${brain.activeRoutine ?? 'nothing'}`);
                if (brain.activePath) p.sendMessage(`§7path: §f${brain.activePath}`);
                await showBrainMenu(p, bot, back);
            },
        },
        {
            text: `Autonomy (brain): ${brain.isAutonomous ? '§aON' : '§cOFF'}`,
            callback: async (p) => {
                const nowOn = !brain.isAutonomous;
                brain.setAutonomous(nowOn);
                p.sendMessage(nowOn ? `§a${bot.name} is thinking again.` : `§e${bot.name} brain paused (puppet mode).`);
                await showBrainMenu(p, bot, back);
            },
        },
        {
            text: `Debug overlay: ${brain.debugOverlay ? '§aON' : '§cOFF'}`,
            callback: async (p) => {
                const on = brain.setDebugOverlay(!brain.debugOverlay);
                p.sendMessage(`§7Debug overlay for ${bot.name}: ${on ? '§aON' : '§cOFF'}`);
                await showBrainMenu(p, bot, back);
            },
        },
        {
            text: 'Print state tree to chat',
            callback: async (p) => {
                printTree(p, brain);
                await showBrainMenu(p, bot, back);
            },
        },
        {
            text: 'Reset toggles',
            callback: async (p) => {
                brain.toggles.clear();
                brain.toggles.save();
                p.sendMessage('§aEvery routine is enabled again.');
                await showBrainMenu(p, bot, back);
            },
        },
        { text: '§7Back', callback: back },
    );

    await UI.action(
        p,
        `${bot.name} — Brain`,
        `§7Routine switches below turn jobs ON/OFF for the brain.\n§7Autonomy turns the whole brain ON/OFF.\n§7Routine: ${brain.getStatusLine()}\n§7Health: ${percent(brain.needs.health)} §7· Hunger: ${percent(brain.needs.hunger)} §7· Threats: ${brain.needs.threats}`,
        buttons,
    );
}

/** Status screen: active path, utility scores and readings. */
function showStatus(p, bot, brain) {
    const scores = Object.entries(brain.getScores())
        .filter(([, score]) => typeof score === 'number')
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id, score]) => `  ${label(id)}: ${score.toFixed(2)}`)
        .join('\n') || '  nothing scored yet';

    const health = brain.context.get('health');
    const healthLine = health && health.maxHealth
        ? `${health.currentHealth}/${health.maxHealth}`
        : 'n/a';

    p.sendMessage([
        `§6${bot.name} §rbrain: ${brain.isPaused ? '§cpaused' : '§arunning'}`,
        `§7routine: §f${brain.activeRoutine ?? 'none'}`,
        `§7path: §f${brain.activePath ?? 'none'}`,
        `§7health: §f${healthLine} §7· hunger: §f${brain.context.get('hunger', 'n/a')} §7· light: §f${brain.context.get('light_level', 'n/a')}`,
        `§7scores:§r\n${scores}`,
        brain.lastFailure
            ? `§elast routine that failed: §f${brain.lastFailure.step}`
            : '',
        brain.lastError ? `§clast error: ${brain.lastError.message ?? brain.lastError}` : '',
    ].filter(Boolean).join('\n'));
}

/** Print the mermaid tree plus the active path to chat. */
function printTree(p, brain) {
    p.sendMessage(`§6Active path:§r ${brain.activePath ?? 'none'}`);
    const diagram = brain.getDiagram();
    for (const line of diagram.split('\n')) p.sendMessage(`§7${line}`);
}
