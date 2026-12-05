import * as Option from "effect/Option";
import { number } from "./decode.ts";
import { at } from "./decoders.ts";
import type { Decoder } from "./decoders.ts";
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
