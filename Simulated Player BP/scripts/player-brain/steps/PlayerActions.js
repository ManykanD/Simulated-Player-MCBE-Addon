import { Direction, EntityComponentTypes } from "@minecraft/server";
import { invalidatePlayerInventory } from "../../inventory/PlayerInventoryCache.js";

/**
 * The bridge between the brain's steps and the simulated player's own actions.
 *
 * Every method here is something a real player can do: hold an item, aim, jump,
 * sneak, walk, break, place, use, drop. Nothing here edits the world directly,
 * which is what the old version had to do because its wrapper never exposed
 * these actions.
 */
export class PlayerActions {
    static bot(context) {
        // The ArtificialPlayer wrapper is a controller adapter for methods that need
        // wrapper-managed bookkeeping (for example the path goal used by its
        // obstacle hop routine). The actual EntityContext.entity stays native.
        return context?.controller ?? context?.entity;
    }

    static entity(context) {
        return context?.entity;
    }

    static inventory(entity) {
        try {
            return entity?.getComponent?.(EntityComponentTypes.Inventory)?.container ?? entity?.getComponent?.("minecraft:inventory")?.container;
        } catch {
            return undefined;
        }
    }

    /** Move a stack between slots in the same container without Container.moveItem. */
    static moveWithin(inventory, from, to, entity = undefined) {
        const item = inventory.getItem(from);
        if (!item) throw new Error(`Cannot move an empty inventory slot: ${from}`);
        if (inventory.getItem(to)) throw new Error(`Cannot move into occupied inventory slot: ${to}`);
        inventory.setItem(to, item);
        try {
            inventory.setItem(from, undefined);
        } catch (error) {
            try {
                inventory.setItem(to, undefined);
            } catch (rollbackError) {
                console.error(`[Brain] inventory move rollback failed: ${rollbackError}`);
            }
            throw error;
        }
        invalidatePlayerInventory(entity);
    }

    /** First empty hotbar slot, or -1. */
    static emptyHotbarSlot(inventory) {
        for (let index = 0; index < 9; index++) {
            if (!inventory.getItem(index)) return index;
        }
        return -1;
    }

    /**
     * Empty the hand by selecting an empty hotbar slot. Bare hands are a valid tool
     * (punching a tree, digging dirt), so holding nothing must never count as a failure.
     * @returns The selected hotbar index, or -1 when every slot is taken (the current slot stays).
     */
    static selectEmptyHand(context) {
        const bot = this.bot(context);
        const inventory = this.inventory(this.entity(context));
        if (!bot || !inventory) return -1;
        try {
            const selected = bot.selectedSlotIndex;
            if (!Number.isInteger(selected) || selected < 0 || selected > 8) return -1;
            if (!inventory.getItem(selected)) return selected;

            const emptyHotbar = this.emptyHotbarSlot(inventory);
            if (emptyHotbar >= 0) {
                bot.selectedSlotIndex = emptyHotbar;
                return emptyHotbar;
            }

            // If the hotbar is full but the pack has room, park the currently
            // held stack in storage and leave the selected slot empty.
            for (let slot = 9; slot < (inventory.size ?? 36); slot++) {
                if (inventory.getItem(slot)) continue;
                this.moveWithin(inventory, selected, slot, this.entity(context));
                return selected;
            }
            return -1;
        } catch {
            return -1;
        }
    }

    /** The game's Direction value for the face of a block that a point lies on. */
    static faceToward(from, target) {
        if (!from || !target) return Direction.Up;
        const dx = from.x - (target.x + 0.5);
        const dy = from.y - (target.y + 0.5);
        const dz = from.z - (target.z + 0.5);
        if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= Math.abs(dz)) return dy > 0 ? Direction.Up : Direction.Down;
        if (Math.abs(dx) >= Math.abs(dz)) return dx > 0 ? Direction.East : Direction.West;
        return dz > 0 ? Direction.South : Direction.North;
    }

    /** Container index of the first stack of this item, or -1. */
    static findItemSlot(entity, typeId) {
        const inventory = this.inventory(entity);
        if (!inventory || !typeId) return -1;
        const size = inventory.size ?? 36;
        for (let slot = 0; slot < size; slot++) {
            if (inventory.getItem(slot)?.typeId === typeId) return slot;
        }
        return -1;
    }

    /** Put a container slot into the player's hand. Returns the hotbar index or -1. */
    static selectSlot(context, slot) {
        const entity = this.entity(context);
        const bot = this.bot(context);
        const inventory = this.inventory(entity);
        if (!bot || !inventory || typeof slot !== "number" || slot < 0) return -1;
        let target = slot;
        try {
            if (target > 8) {
                let free = this.emptyHotbarSlot(inventory);
                if (free < 0) free = undefined;
                if (free === undefined) {
                    // A full hotbar is normal once the bot carries building blocks.
                    // Make room by parking the least useful stack in the pack
                    // instead of mining with whatever happens to be in hand.
                    free = this.makeHotbarRoom(inventory, bot.selectedSlotIndex, entity);
                    if (free === undefined) return -1;
                }
                this.moveWithin(inventory, target, free, entity);
                target = free;
            }
            bot.selectedSlotIndex = target;
            return target;
        } catch {
            return -1;
        }
    }

    /** How much the bot wants to keep an item in its hand. Lower is more expendable. */
    static handPriority(typeId) {
        const id = String(typeId ?? "");
        if (/(_pickaxe|_axe|_shovel|_hoe|_sword|_shears|shield|bow|crossbow)$/.test(id)) return 100;
        if (/(bread|_stew|_soup|apple|carrot|potato|beef|porkchop|mutton|chicken|rabbit|cod|salmon|cookie|melon_slice|_berr)/.test(id)) return 90;
        if (id === "minecraft:torch") return 60;
        if (/(bucket|water_bucket|lava_bucket|flint_and_steel)/.test(id)) return 50;
        return 0;
    }

    /**
     * Frees one hotbar slot by moving the most expendable stack into the pack.
     * @returns The freed hotbar index, or undefined when nothing can be moved.
     */
    static makeHotbarRoom(inventory, keepSlot, entity = undefined) {
        const size = inventory.size ?? 36;
        let storage = -1;
        for (let index = 9; index < size; index++) {
            if (!inventory.getItem(index)) { storage = index; break; }
        }
        if (storage < 0) return undefined;
        let candidate = -1;
        let candidatePriority = Infinity;
        for (let index = 0; index < 9; index++) {
            if (index === keepSlot) continue;
            const item = inventory.getItem(index);
            if (!item) return index;
            const priority = this.handPriority(item.typeId);
            if (priority < candidatePriority) {
                candidatePriority = priority;
                candidate = index;
            }
        }
        if (candidate < 0) return undefined;
        this.moveWithin(inventory, candidate, storage, entity);
        return candidate;
    }

    /** Put a stack of this item into the player's hand. */
    static selectItem(context, typeId) {
        const slot = this.findItemSlot(this.entity(context), typeId);
        if (slot < 0) return -1;
        return this.selectSlot(context, slot);
    }

    /** Aim with the native SimulatedPlayer look API on context.entity. */
    static aim(context, target) {
        const entity = this.entity(context);
        const controller = this.bot(context);
        if (!entity?.isValid || !target) return false;

        try {
            if (target?.id && typeof entity.lookAtEntity === "function") {
                entity.lookAtEntity(target, "Continuous");
                return true;
            }
            if (target?.permutation && typeof entity.lookAtBlock === "function") {
                const p = target.location;
                entity.lookAtBlock({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }, "UntilMove");
                return true;
            }
            const point = this.lookPoint(target);
            if (!point) return false;
            if (typeof entity.lookAtLocation === "function") {
                entity.lookAtLocation(point, "UntilMove");
                return true;
            }
            if (typeof controller?.lookAt === "function") return controller.lookAt(point, "UntilMove");
        } catch { /* report failure to the caller without calling unsupported Entity.lookAt */ }
        return false;
    }

    /** Same points AI Players aims at: entity head, block center, or a raw location. */
    static lookPoint(target) {
        if (typeof target.getHeadLocation === 'function') {
            try { return target.getHeadLocation(); } catch { /* fall through */ }
        }
        const loc = target.location ?? target;
        if (!loc || typeof loc.x !== 'number') return null;
        // A block has a typeId and an integer location: aim at its center.
        if (target.typeId && Number.isInteger(loc.x)) {
            return { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 };
        }
        return { x: loc.x, y: loc.y, z: loc.z };
    }

    /**
     * Play the pack's own one-shot player arm-swing animation after a block is
     * placed. The vanilla attack animation reads variable.attack_time, which
     * the engine owns and script Molang cannot drive, so that gave no visible
     * swing. This animation uses query.anim_time instead.
     * @returns {boolean} Whether the animation request was accepted.
     */
    static playBlockPlacementAnimation(context) {
        const entity = this.entity(context);
        if (!entity?.isValid || typeof entity.playAnimation !== "function") return false;
        try {
            entity.playAnimation("animation.spui.player.place_swing", {
                blendOutTime: 0.05,
                stopExpression: "query.anim_time >= 0.3"
            });
            return true;
        } catch {
            return false;
        }
    }

    static setSneaking(context, value) {
        try {
            const bot = this.bot(context);
            if (bot) {
                bot.isSneaking = value;
                return true;
            }
            const entity = this.entity(context);
            if (entity) {
                entity.isSneaking = value;
                return true;
            }
        } catch {
            return false;
        }
        return false;
    }

    static jump(context) {
        try {
            if (this.bot(context)?.jump?.()) return true;
        } catch {
            return false;
        }
        return false;
    }

    static stopMovement(context) {
        try {
            this.bot(context)?.stopMoving?.();
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Start using the held item the way a player holds down use: drawing a bow,
     * raising a shield. Returns false when the body cannot report it.
     */
    static useHeld(context) {
        const entity = this.entity(context);
        const bot = entity ?? context?.controller;
        let tried = false;
        try {
            if (typeof bot?.useItem === 'function') {
                tried = true;
                bot.useItem();
            }
        } catch {
            // Fall through to the item use component.
        }
        // Only trust the body when it actually reports that it is using the item.
        if (tried && this.isUsingHeldItem(context)) return true;
        try {
            const itemUse = entity?.getComponent?.('minecraft:item_use');
            if (typeof itemUse?.useItem === 'function') {
                itemUse.useItem();
                return true;
            }
        } catch {
            return tried;
        }
        return tried;
    }

    static isUsingHeldItem(context) {
        const entity = this.entity(context);
        try {
            if (entity?.isUsingItem === true) return true;
            return entity?.getComponent?.('minecraft:item_use')?.isUsingItem === true;
        } catch {
            return false;
        }
    }

    /** Stop using the held item: looses a drawn arrow, lowers a shield. */
    static releaseHeld(context) {
        const entity = this.entity(context);
        const bot = entity ?? context?.controller;
        try {
            if (typeof bot?.stopUsingItem === 'function') bot.stopUsingItem();
        } catch {
            // Fall through to the item use component.
        }
        try {
            const itemUse = entity?.getComponent?.('minecraft:item_use');
            if (typeof itemUse?.releaseUsingItem === 'function') {
                itemUse.releaseUsingItem();
                return true;
            }
        } catch {
            return false;
        }
        return true;
    }

    /** Count of a stack type across the real container. */
    static count(context, typeId) {
        const inventory = this.inventory(this.entity(context));
        if (!inventory || !typeId) return 0;
        let total = 0;
        for (let slot = 0; slot < (inventory.size ?? 36); slot++) {
            const item = inventory.getItem(slot);
            if (item?.typeId === typeId) total += item.amount ?? 1;
        }
        return total;
    }

    /** Put one stack of an item into an equipment slot, taking it out of the pack. */
    static equipFromInventory(context, typeId, slot) {
        const entity = this.entity(context);
        const inventory = this.inventory(entity);
        if (!entity || !inventory || !typeId) return false;
        let equipment;
        try {
            equipment = entity.getComponent?.('minecraft:equippable');
        } catch {
            return false;
        }
        if (!equipment) return false;
        let from = -1;
        for (let i = 0; i < (inventory.size ?? 36); i++) {
            if (inventory.getItem(i)?.typeId === typeId) {
                from = i;
                break;
            }
        }
        if (from === -1) return false;
        const held = inventory.getItem(from);
        if (!held) return false;
        try {
            // Keep enchantments, durability, name and lore: equip the real stack, not a bare typeId copy.
            const equipStack = held.clone ? held.clone() : { typeId: held.typeId, amount: 1 };
            equipStack.amount = 1;
            equipment.setEquipment(slot, equipStack);
        } catch {
            return false;
        }
        try {
            if ((held.amount ?? 1) > 1) {
                held.amount -= 1;
                inventory.setItem(from, held);
            } else {
                inventory.setItem(from, undefined);
            }
            invalidatePlayerInventory(entity);
        } catch {
            // The worn copy stays even if the slot cannot be rewritten.
        }
        return true;
    }

    /** Distance from the bot's feet to a point or block. */
    static distanceTo(context, target) {
        const entity = this.entity(context);
        const location = target?.location ?? target;
        if (!entity || !location || typeof location.x !== "number") return Infinity;
        const dx = entity.location.x - location.x;
        const dy = entity.location.y - location.y;
        const dz = entity.location.z - location.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
}
