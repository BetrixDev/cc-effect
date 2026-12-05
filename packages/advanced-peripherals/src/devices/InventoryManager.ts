import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { attempt } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import { itemStack, slotItemStack } from "../internal/decode.ts";
import { filter } from "../internal/encode.ts";
import type { Side } from "../types/common.ts";
import type { SlotItemFilter } from "../types/filters.ts";
import type { ItemStack, SlotItemStack } from "../types/stacks.ts";

/** An armor slot: 100 boots, 101 leggings, 102 chestplate, 103 helmet. */
export type ArmorSlot = 100 | 101 | 102 | 103;

/** Player inventory slots: 0 to 35 the main inventory (0 to 8 the hotbar), 36 the off hand. */
export const offHandSlot = 36;

/**
 * An Inventory Manager (`inventory_manager`): the inventory of the player whose Memory Card is in
 * it, and moves between that and a container next to the manager. Without a bound Memory Card,
 * calls about the player fail with `PeripheralCallError`.
 */
export interface InventoryManager {
  readonly name: string;
  /** The bound player's name; `None` without a bound Memory Card. */
  readonly owner: Effect.Effect<Option.Option<string>, Peripheral.PeripheralFailure>;
  /** The player's main inventory, slots 0 to 35. */
  readonly items: Effect.Effect<ReadonlyArray<SlotItemStack>, Peripheral.PeripheralFailure>;
  /** What the player wears, in slots 100 to 103. */
  readonly armor: Effect.Effect<ReadonlyArray<SlotItemStack>, Peripheral.PeripheralFailure>;
  /**
   * Whether the player wears something in `slot`. Read from `armor`: AP's own `isWearing` compares
   * against the wrong index and is always false.
   */
  readonly isWearing: (slot: ArmorSlot) => Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  readonly mainHand: Effect.Effect<Option.Option<ItemStack>, Peripheral.PeripheralFailure>;
  readonly offHand: Effect.Effect<Option.Option<ItemStack>, Peripheral.PeripheralFailure>;
  /** The first empty main-inventory slot; `None` if it is full. */
  readonly freeSlot: Effect.Effect<Option.Option<number>, Peripheral.PeripheralFailure>;
  /** How many main-inventory slots are empty. */
  readonly emptySlots: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /** The items in the container on `side` of the manager, by slot (from 0). */
  readonly container: (side: Side) => Effect.Effect<ReadonlyArray<SlotItemStack>, ApFailure>;
  /**
   * Moves items matching `item` from the container on `side` to the player (into `toSlot`, if
   * given): how many moved.
   */
  readonly give: (side: Side, item: SlotItemFilter) => Effect.Effect<number, ApFailure>;
  /**
   * Moves items matching `item` from the player (from `fromSlot`, if given) to the container on
   * `side`: how many moved.
   */
  readonly take: (side: Side, item: SlotItemFilter) => Effect.Effect<number, ApFailure>;
}

export const InventoryManager = Peripheral.kind(
  ["inventory_manager", "inventoryManager"],
  (device): InventoryManager => {
    const armor = device.get(Lua.array(slotItemStack), "getArmor");

    return {
      name: device.name,
      owner: device.get(Lua.optional(Lua.string), "getOwner"),
      items: device.get(Lua.array(slotItemStack), "getItems"),
      armor,
      isWearing: (slot) => Effect.map(armor, (worn) => worn.some((stack) => stack.slot === slot)),
      mainHand: device.get(Lua.optional(itemStack), "getItemInHand"),
      offHand: device.get(Lua.optional(itemStack), "getItemInOffHand"),
      freeSlot: device.get(
        Lua.map(Lua.number, (slot) => (slot < 0 ? Option.none() : Option.some(slot))),
        "getFreeSlot",
      ),
      emptySlots: device.get(Lua.number, "getEmptySpace"),
      container: (side) => attempt(device, Lua.array(slotItemStack), "getItemsChest", side),
      give: (side, item) => attempt(device, Lua.number, "addItemToPlayer", side, filter(item)),
      take: (side, item) => attempt(device, Lua.number, "removeItemFromPlayer", side, filter(item)),
    };
  },
);
