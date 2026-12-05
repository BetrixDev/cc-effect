import type { NbtCompound } from "./common.ts";

/**
 * What a filter matches: a registry `name` (`"minecraft:iron_ingot"`), a `tag`
 * (`"c:ingots/iron"`, without `#`), or a `fingerprint` (from `/advancedperipherals getHashItem`).
 * A string on its own is a name, or a tag if it starts with `#`.
 */
export type Match =
  | { readonly name: string; readonly tag?: never; readonly fingerprint?: never }
  | { readonly tag: string; readonly name?: never; readonly fingerprint?: never }
  | { readonly fingerprint: string; readonly name?: never; readonly tag?: never };

/** Data components to match: SNBT (`"{\"minecraft:damage\":0}"`) or a table. */
export type Components = string | NbtCompound;

/** Which items, and how many (default 64). */
export type ItemFilter =
  | string
  | (Match & {
      readonly count?: number | undefined;
      readonly components?: Components | undefined;
    });

/**
 * An `ItemFilter` for a player's inventory (Inventory Manager), which can also pick the slot to take
 * from or put into: 0 to 35 the main inventory, 36 the off hand, 100 to 103 armor (boots to helmet).
 */
export type SlotItemFilter =
  | string
  | (Match & {
      readonly count?: number | undefined;
      readonly components?: Components | undefined;
      readonly fromSlot?: number | undefined;
      readonly toSlot?: number | undefined;
    });

/** Which fluid, and how many millibuckets (default 1000). */
export type FluidFilter =
  | string
  | (Match & {
      readonly count?: number | undefined;
      readonly components?: Components | undefined;
    });

/** Which Mekanism chemical, and how many millibuckets (default 1000). */
export type ChemicalFilter =
  | string
  | (Match & {
      readonly count?: number | undefined;
    });
