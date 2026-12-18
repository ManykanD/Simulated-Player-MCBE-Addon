// InventoryMenu.js — view a Simulated Player's inventory, hotbar and equipment.

import UI from '../library/UI.js';
import { openBotInventory } from '../library/BotInventoryViewer.js';

/** @typedef {import('../classes/ArtificialPlayer.js').ArtificialPlayer} ArtificialPlayer */

const HOTBAR_END = 8;

const EQUIPMENT = [
    ['Head', 'Head'],
    ['Chest', 'Chest'],
    ['Legs', 'Legs'],
    ['Feet', 'Feet'],
    ['Offhand', 'Offhand'],
];

const pretty = (id) => String(id).replace('minecraft:', '').replace(/_/g, ' ');
const describe = (item) => `${pretty(item.typeId)} x${item.amount}`;

function ready(p, bot) {
    if (bot && bot.isValid && bot.inventory) return true;
    p.sendMessage('§cThis simulated player (or its inventory) is no longer available.');
    return false;
}

/** Multi-line details for one ItemStack. */
function itemDetails(item) {
    const lines = [
        `§7Type: §f${item.typeId}`,
        `§7Amount: §f${item.amount}/${item.maxAmount}`,
    ];
    if (item.nameTag) lines.push(`§7Name: §f${item.nameTag}`);

    try {
        const d = item.getComponent('minecraft:durability');
        if (d) lines.push(`§7Durability: §f${d.maxDurability - d.damage}/${d.maxDurability}`);
    } catch { /* component not available */ }

    try {
        const ench = item.getComponent('minecraft:enchantable')?.getEnchantments();
        if (ench && ench.length) {
            lines.push(`§7Enchantments: §f${ench.map((e) => `${pretty(e.type.id)} ${e.level}`).join(', ')}`);
        }
    } catch { /* component not available */ }

    return lines.join('\n');
}

function equipmentRead(bot) {
    const eq = bot.equippable;
    return EQUIPMENT.map(([label, slot]) => {
        try {
            return { label, slot, item: eq?.getEquipment(slot) };
        } catch {
            return { label, slot, item: undefined, error: true };
        }
    });
}

/* ---------------------------------------------------------------------- *
 *  Main inventory screen
 * ---------------------------------------------------------------------- */

/**
 * @param {import('@minecraft/server').Player} p
 * @param {ArtificialPlayer} bot
 * @param {(p: import('@minecraft/server').Player) => any} back
 */
export async function showInventory(p, bot, back) {
    if (!ready(p, bot)) return;
    const again = (p) => showInventory(p, bot, back);
    const inv = bot.inventory;

    let used = 0;
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)) used++;

    const held = inv.getItem(bot.slot);
    const body = [
        `§7Slots used: §f${used}/${inv.size}`,
        `§7Selected slot: §f${bot.slot}`,
        `§7Holding: ${held ? `§f${describe(held)}` : '§8nothing'}`,
    ].join('\n');

    await UI.action(p, `${bot.name}: Inventory`, body, [
        {
            text: '§lChest view§r (drag & drop)',
            callback: (p) => {
                if (!openBotInventory(p, bot)) {
                    p.sendMessage('§cCouldn\'t open the chest view. Check the content log (is the InvSee projector entity installed?).');
                }
            },
        },
        { text: 'Hotbar (0-8)', callback: (p) => showSlots(p, bot, 'Hotbar', 0, HOTBAR_END, again) },
        { text: 'Main inventory (9-35)', callback: (p) => showSlots(p, bot, 'Main inventory', HOTBAR_END + 1, inv.size - 1, again) },
        { text: 'Equipment', callback: (p) => showEquipment(p, bot, again) },
        { text: 'Refresh', callback: again },
        { text: 'Back', callback: back },
    ]);
}

/* ---------------------------------------------------------------------- *
 *  A range of slots
 * ---------------------------------------------------------------------- */

async function showSlots(p, bot, title, from, to, back) {
    if (!ready(p, bot)) return;
    const again = (p) => showSlots(p, bot, title, from, to, back);
    const inv = bot.inventory;

    const entries = [];
    for (let i = from; i <= Math.min(to, inv.size - 1); i++) {
        const item = inv.getItem(i);
        if (item) entries.push({ i, item });
    }

    const body = entries.length
        ? `§7${entries.length} stack(s) in slots ${from}-${to}. §a>§7 marks the selected slot.`
        : `§8Slots ${from}-${to} are empty.`;

    await UI.action(p, `${bot.name}: ${title}`, body, [
        ...entries.map(({ i, item }) => ({
            text: `${i === bot.slot ? '§a> §r' : ''}[${i}] ${describe(item)}`,
            callback: (p) => showSlot(p, bot, i, again),
        })),
        { text: 'Refresh', callback: again },
        { text: 'Back', callback: back },
    ]);
}

/* ---------------------------------------------------------------------- *
 *  One slot: details + actions
 * ---------------------------------------------------------------------- */

async function showSlot(p, bot, slot, back) {
    if (!ready(p, bot)) return;
    const item = bot.inventory.getItem(slot);

    if (!item) {
        p.sendMessage(`§7Slot ${slot} is empty now.`);
        return back(p);
    }

    const again = (p) => showSlot(p, bot, slot, back);
    const hotbar = slot <= HOTBAR_END;
    const buttons = [];

    if (hotbar) {
        buttons.push({
            text: 'Select this slot',
            callback: async (p) => {
                try { bot.slot = slot; } catch (e) { p.sendMessage(`§c${e?.message ?? e}`); }
                await again(p);
            },
        });
    }

    buttons.push({
        text: 'Use item',
        callback: async (p) => {
            try {
                p.sendMessage(`§7[${bot.name}] useItemInSlot(${slot}) -> ${bot.useItemInSlot(slot)}`);
            } catch (e) {
                p.sendMessage(`§c${e?.message ?? e}`);
            }
            await again(p);
        },
    });

    if (hotbar) {
        buttons.push({
            text: 'Drop (selects slot, drops it)',
            callback: async (p) => {
                try {
                    bot.slot = slot;
                    p.sendMessage(`§7[${bot.name}] dropSelectedItem -> ${bot.dropSelectedItem()}`);
                } catch (e) {
                    p.sendMessage(`§c${e?.message ?? e}`);
                }
                await again(p);
            },
        });
    }

    buttons.push({ text: 'Back', callback: back });

    await UI.action(p, `${bot.name}: Slot ${slot}`, itemDetails(item), buttons);
}

/* ---------------------------------------------------------------------- *
 *  Equipment (armor + offhand)
 * ---------------------------------------------------------------------- */

async function showEquipment(p, bot, back) {
    if (!ready(p, bot)) return;
    const again = (p) => showEquipment(p, bot, back);

    const rows = equipmentRead(bot);
    const body = rows
        .map((r) => `§7${r.label}: ${r.error ? '§8unavailable' : r.item ? `§f${describe(r.item)}` : '§8empty'}`)
        .join('\n');

    await UI.action(p, `${bot.name}: Equipment`, body, [
        ...rows.filter((r) => r.item).map((r) => ({
            text: `${r.label}: ${describe(r.item)}`,
            callback: async (p) => {
                await UI.action(p, `${bot.name}: ${r.label}`, itemDetails(r.item), [
                    { text: 'Back', callback: again },
                ]);
            },
        })),
        { text: 'Refresh', callback: again },
        { text: 'Back', callback: back },
    ]);
}