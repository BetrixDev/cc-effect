import * as Option from "effect/Option";
import type { ItemDetail } from "../peripherals/Inventory.ts";
import { number, record, string, strings } from "./decode.ts";
import { at } from "./decoders.ts";
import type { Decoder } from "./decoders.ts";
import { keysOf } from "./lua.ts";
import type { LuaValue } from "./lua.ts";

/** One of the given literals. */
export const literal =
  <const L extends ReadonlyArray<string | number | boolean>>(...literals: L): Decoder<L[number]> =>
  (value) =>
    Option.fromUndefinedOr(literals.find((literal) => literal === value));

/** Any value at all, as it is. */
export const unknown: Decoder<LuaValue> = (value) => Option.some(value);

/** A block position table, `{ x, y, z }`. */
export const position: Decoder<{ readonly x: number; readonly y: number; readonly z: number }> = (value) => {
  const get = at(value);

  return Option.all({ x: get("x", number), y: get("y", number), z: get("z", number) });
};

/**
 * An item, as `getItemDetail` (an inventory's, or a turtle's with `detailed`) describes it; `None`
 * when a field every item has is missing.
 */
export const itemDetail: Decoder<ItemDetail> = (value) => {
  const get = at(value);

  return Option.all({
    raw: record(value),
    name: get("name", string),
    count: get("count", number),
    displayName: get("displayName", string),
    maxCount: get("maxCount", number),
  }).pipe(
    Option.map((required) => ({
      ...required,
      tags: keysOf(required.raw["tags"]),
      nbt: get("nbt", string),
      damage: get("damage", number),
      maxDamage: get("maxDamage", number),
      durability: get("durability", number),
      lore: Option.getOrElse(get("lore", strings), () => []),
    })),
  );
};
