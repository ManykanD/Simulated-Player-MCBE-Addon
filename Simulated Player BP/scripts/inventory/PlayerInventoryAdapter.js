import { system } from "@minecraft/server";
import { InventoryUtil } from "../utils/InventoryUtil.js";
import { registerPlayerInventoryInvalidator } from "./PlayerInventoryCache.js";

/**
 * The brain's inventory API, backed by a player's real container.
 *
 * The pack's inventory component only ever attaches to mobs, so on a simulated
 * player every inventory read returned nothing: crafting, eating, throwing and
 * chest work silently did nothing. This adapter gives the same methods over the
 * player's own 36 slots, which is where the items actually are.
 */
export class PlayerInventoryAdapter {
    static #cache = new Map();

    static get(entity) {
        if (!entity?.id) return undefined;
        let adapter = this.#cache.get(entity.id);
        if (!adapter || adapter.entity !== entity) {
            adapter = new PlayerInventoryAdapter(entity);
            this.#cache.set(entity.id, adapter);
        }
        return adapter;
    }

    #cacheTick = -1;
    #slots = [];
    #typeIdToSlots = new Map();

    constructor(entity) {
        this.entity = entity;
        // Direct container writes elsewhere notify this adapter by entity id.
        this._invalidateBound = () => this.invalidate();
        registerPlayerInventoryInvalidator(entity?.id, this._invalidateBound);
    }

    /** Drop the tick snapshot so the next read scans the real container again. */
    invalidate() {
        this.#cacheTick = -1;
        this.#slots = [];
        this.#typeIdToSlots.clear();
    }

    /** Build the slot list and type index once per game tick, or after a write. */
    #ensureCache() {
        const tick = system.currentTick;
        if (this.#cacheTick === tick) return this.#typeIdToSlots;
        this.#cacheTick = tick;
        this.#slots = [];
        this.#typeIdToSlots.clear();
        const container = this.container;
        if (!container) return this.#typeIdToSlots;
        try {
            const size = container.size ?? 0;
            const slots = new Array(size);
            for (let slot = 0; slot < size; slot++) {
                const item = container.getItem(slot);
                slots[slot] = item;
                if (!item) continue;
                const slotsOfType = this.#typeIdToSlots.get(item.typeId);
                if (slotsOfType) slotsOfType.push(slot);
                else this.#typeIdToSlots.set(item.typeId, [slot]);
            }
            this.#slots = slots;
        } catch {
            // The entity or container went away while reading.
        }
        return this.#typeIdToSlots;
    }

    get container() {
        try {
            return InventoryUtil.getContainer(this.entity);
        } catch {
            return undefined;
        }
    }

    get size() {
        return this.container?.size ?? 0;
    }

    get slots() {
        this.#ensureCache();
        return this.#slots;
    }

    refreshSlots() {
        // The container is the source of truth. Drop the tick snapshot so the
        // next read sees the latest slots.
        this.invalidate();
    }

    // #region Reading

    getSlot(slot) {
        return this.container?.getItem(slot);
    }

    findItemType(typeId) {
        const slotsOfType = this.#ensureCache().get(typeId);
        if (!slotsOfType || slotsOfType.length === 0) return undefined;
        return this.#slots[slotsOfType[0]];
    }

    countItemType(typeId) {
        const slotsOfType = this.#ensureCache().get(typeId);
        if (!slotsOfType) return 0;
        let count = 0;
        for (const slot of slotsOfType) count += this.#slots[slot].amount;
        return count;
    }

    countItemTypeOfFamily(family) {
        let count = 0;
        for (const item of this.slots) {
            if (item?.typeId?.includes(family)) count += item.amount;
        }
        return count;
    }

    hasItemType(typeId) {
        return this.findItemType(typeId) !== undefined;
    }

    hasItemStack(itemStack) {
        return this.countItemType(itemStack?.typeId) >= (itemStack?.amount ?? 1);
    }

    hasSpaceForItemStack(itemStack) {
        const slots = this.slots;
        if (slots.length === 0) return false;
        const max = itemStack?.maxAmount ?? 64;
        let remaining = itemStack?.amount ?? 1;
        for (let slot = 0; slot < slots.length; slot++) {
            const existing = slots[slot];
            if (!existing) return true;
            if (existing.typeId !== itemStack?.typeId) continue;
            remaining -= max - existing.amount;
            if (remaining <= 0) return true;
        }
        return false;
    }

    // #region Writing

    giveItem(itemStack) {
        const container = this.container;
        if (!container || !itemStack) return undefined;
        try {
            return container.addItem(itemStack);
        } catch {
            return itemStack;
        } finally {
            this.invalidate();
        }
    }

    addItem(itemStack) {
        return this.giveItem(itemStack);
    }

    setSlot(slot, itemStack) {
        try {
            this.container?.setItem(slot, itemStack);
        } finally {
            this.invalidate();
        }
    }

    clearSlot(slot) {
        this.setSlot(slot, undefined);
    }

    removeItem(itemStack) {
        try {
            InventoryUtil.removeItem(this.entity, itemStack);
        } finally {
            this.invalidate();
        }
    }

    depositSlotToContainer(slot, container, count) {
        try {
            return InventoryUtil.transferItemAmount(this.container, slot, container, count);
        } finally {
            this.invalidate();
        }
    }

    depositItemStackToContainerSlot(itemStack, container, toSlot) {
        try {
            return InventoryUtil.tryMoveItemToContainer(this.entity, itemStack, toSlot, container);
        } finally {
            this.invalidate();
        }
    }

    withdrawFromContainerSlot(source, slot, count) {
        try {
            return InventoryUtil.transferItemAmount(source, slot, this.container, count);
        } finally {
            this.invalidate();
        }
    }

    mergeAndCompact() {
        // A container manages its own stacking; nothing to do here.
    }
}
