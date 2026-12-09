import { Lua } from "@cc-effect/cc";
import type { ItemDetail, Stack } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import { createKind } from "../internal/call.ts";
import { detail, itemCounts, slots } from "../internal/items.ts";
import { encodeFilter } from "../internal/stock.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { ItemCount } from "../types/items.ts";

/**
 * A value in a stock filter: equal to a string, number or boolean, or a comparison built with
 * `Match`.
 */
export type FilterValue =
  | string
  | number
  | boolean
  | { readonly _op: "not"; readonly value: FilterValue }
  | { readonly _op: "any" | "all"; readonly value: ReadonlyArray<FilterValue> }
  | { readonly _op: ">" | ">=" | "<" | "<=" | "==" | "~="; readonly value: number }
  | { readonly _op: "glob" | "regex"; readonly value: string };

/**
 * Which stock to request. Every field given must match the item as CC details it; `name` without a
 * namespace means `minecraft:`. `tags` must all be on the item. `limit` caps how many of the
 * matching items are sent (all of them if left out).
 */
export interface StockFilter {
  readonly name?: FilterValue | undefined;
  readonly displayName?: FilterValue | undefined;
  /** How many the network holds, e.g. `Match.atLeast(64)`. */
  readonly count?: FilterValue | undefined;
  readonly tags?: ReadonlyArray<string> | undefined;
  readonly limit?: number | undefined;
  /** More fields of CC's item detail to match (`enchantments`, `damage`, ...), as Create compares them. */
  readonly fields?: Lua.LuaRecord | undefined;
}

/** Builds the comparisons a `StockFilter` field can hold. */
export const Match = {
  not: (value: FilterValue): FilterValue => ({ _op: "not", value }),
  any: (...value: ReadonlyArray<FilterValue>): FilterValue => ({ _op: "any", value }),
  all: (...value: ReadonlyArray<FilterValue>): FilterValue => ({ _op: "all", value }),
  /** `*` matches anything, `?` one character. */
  glob: (pattern: string): FilterValue => ({ _op: "glob", value: pattern }),
  /** A Java regular expression that must match the whole value. */
  regex: (pattern: string): FilterValue => ({ _op: "regex", value: pattern }),
  above: (value: number): FilterValue => ({ _op: ">", value }),
  atLeast: (value: number): FilterValue => ({ _op: ">=", value }),
  below: (value: number): FilterValue => ({ _op: "<", value }),
  atMost: (value: number): FilterValue => ({ _op: "<=", value }),
};

/**
 * A Stock Ticker (`Create_StockTicker`): sees the stock of every inventory its stock links reach,
 * and sends packages of it to an address.
 */
export interface StockTicker {
  readonly name: string;
  /** Every item in stock and how many, in Create's order. */
  readonly stock: Effect.Effect<ReadonlyArray<ItemCount>, CreateFailure>;
  /** `stock` with CC's full detail of each item (`displayName`, `tags`, ...); slower. */
  readonly detailedStock: Effect.Effect<ReadonlyArray<ItemDetail>, CreateFailure>;
  /** One entry of `stock`, from 1, in full detail. */
  readonly stockItem: (index: number) => Effect.Effect<Option.Option<ItemDetail>, CreateFailure>;
  /**
   * Sends stock matching any of `filters` in packages addressed to `address`, and says how many
   * items it sent.
   */
  readonly request: (
    address: string,
    ...filters: ReadonlyArray<StockFilter>
  ) => Effect.Effect<number, CreateFailure>;
  /** Payments taken by its shops: the inventory behind its counter. */
  readonly payments: Effect.Effect<ReadonlyArray<Stack>, CreateFailure>;
  readonly payment: (slot: number) => Effect.Effect<Option.Option<ItemDetail>, CreateFailure>;
}

const detailedList = Lua.array(Lua.itemDetail);

export const StockTicker = createKind("Create_StockTicker", (device): StockTicker => ({
  name: device.name,
  stock: device.get(itemCounts, "stock"),
  detailedStock: device.get(detailedList, "stock", true),
  stockItem: (index) => device.get(detail, "getStockItemDetail", index),
  request: (address, ...filters) => {
    const bad = filters.find(
      ({ limit }) => limit !== undefined && (limit < 1 || Math.floor(limit) !== limit),
    );

    return bad === undefined
      ? device.get(Lua.number, "requestFiltered", address, ...filters.map(encodeFilter))
      : device.invalid("requestFiltered", `limit must be a whole number from 1, got ${bad.limit}`);
  },
  payments: device.get(slots, "list"),
  payment: (slot) => device.get(detail, "getItemDetail", slot),
}));
