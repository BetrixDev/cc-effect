import type { InventoryManager, ItemFilter } from "../src/index.ts";

declare const manager: InventoryManager;

export const filters: ReadonlyArray<ItemFilter> = [
  "minecraft:iron_ingot",
  "#c:ingots",
  { name: "minecraft:iron_ingot", count: 32 },
  { tag: "c:ingots" },
  { fingerprint: "ab12" },
];

// @ts-expect-error a filter matches by one of name, tag or fingerprint
export const both: ItemFilter = { name: "minecraft:iron_ingot", tag: "c:ingots" };

// @ts-expect-error only the Inventory Manager's filters have slots
export const slotted: ItemFilter = { name: "minecraft:iron_ingot", toSlot: 3 };

export const toSlot = manager.give("front", { name: "minecraft:iron_ingot", toSlot: 36 });

export const wearing = manager.isWearing(103);

// @ts-expect-error armor slots are 100 to 103
export const notArmor = manager.isWearing(4);
