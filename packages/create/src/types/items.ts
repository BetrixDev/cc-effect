import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";

/** An item and how many, as Create lists stock, orders and package contents. */
export interface ItemCount {
  /** `minecraft:iron_ingot`. */
  readonly name: string;
  /** Can be larger than a stack: the stock ticker counts a whole network. */
  readonly count: number;
  readonly nbt: Option.Option<string>;
  /** The whole table Create returned. */
  readonly raw: Lua.LuaRecord;
}

/**
 * An item to put in one of a request's or shop's nine slots: a name (one of it), or a name and a
 * count up to 256. Where a list of slots is asked for, `false` stands for an empty slot.
 */
export type SlotItem = string | { readonly name: string; readonly count?: number | undefined };
