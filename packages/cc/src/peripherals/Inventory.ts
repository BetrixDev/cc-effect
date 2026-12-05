import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Decode from "../internal/decode.ts";
import { indexed, keysOf } from "../internal/lua.ts";
import type { LuaRecord, LuaValue } from "../internal/lua.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";

/** A stack in an inventory slot, as `list` gives it. */
export interface Stack {
  readonly slot: number;
  readonly name: string;
  readonly count: number;
  readonly nbt: Option.Option<string>;
}

/**
 * What `getItemDetail` says about a stack. Fields CC added in later versions, or gives only for some
 * items, are `Option`s; `tags` are the item's tag names.
 */
export interface ItemDetail {
  readonly name: string;
  readonly count: number;
  readonly displayName: string;
  readonly maxCount: number;
  readonly tags: ReadonlyArray<string>;
  readonly nbt: Option.Option<string>;
  readonly damage: Option.Option<number>;
  readonly maxDamage: Option.Option<number>;
  /** 0 to 1. */
  readonly durability: Option.Option<number>;
  readonly lore: ReadonlyArray<string>;
  /** The whole table CC returned, for fields not listed here. */
  readonly raw: LuaRecord;
}

/** Moves items between this inventory and another one on the same network. */
export interface Transfer {
  readonly fromSlot: number;
  /** At most this many; the stack's size if not given. */
  readonly limit?: number | undefined;
  /** A slot in the receiving inventory; any slot that fits if not given. */
  readonly toSlot?: number | undefined;
}

/** An inventory (`inventory`): chests, barrels, furnaces and the rest. Every call yields a tick. */
export interface Inventory {
  readonly name: string;
  readonly size: Effect.Effect<number, PeripheralFailure>;
  /** The occupied slots, in slot order. */
  readonly list: Effect.Effect<ReadonlyArray<Stack>, PeripheralFailure>;
  /** The stack in `slot`, or `None` for an empty slot. A slot out of range fails. */
  readonly item: (slot: number) => Effect.Effect<Option.Option<ItemDetail>, PeripheralFailure>;
  readonly itemLimit: (slot: number) => Effect.Effect<number, PeripheralFailure>;
  /** Moves items to the inventory `to` (a name, or a handle); the number moved. */
  readonly push: (
    options: Transfer & { readonly to: string | { readonly name: string } },
  ) => Effect.Effect<number, PeripheralFailure>;
  /** Moves items from the inventory `from` into this one; the number moved. */
  readonly pull: (
    options: Transfer & { readonly from: string | { readonly name: string } },
  ) => Effect.Effect<number, PeripheralFailure>;
}

const field = <A>(value: LuaValue, key: string, decode: (value: LuaValue) => Option.Option<A>) =>
  Decode.record(value).pipe(Option.flatMap((record) => decode(record[key])));

const stackOf = ([slot, value]: readonly [number, LuaValue]): ReadonlyArray<Stack> =>
  Option.match(
    Option.all({ name: field(value, "name", Decode.string), count: field(value, "count", Decode.number) }),
    {
      onNone: () => [],
      onSome: ({ name, count }) => [{ slot, name, count, nbt: field(value, "nbt", Decode.string) }],
    },
  );

const detailOf = (value: LuaValue): Option.Option<ItemDetail> =>
  Option.all({
    raw: Decode.record(value),
    name: field(value, "name", Decode.string),
    count: field(value, "count", Decode.number),
    displayName: field(value, "displayName", Decode.string),
    maxCount: field(value, "maxCount", Decode.number),
  }).pipe(
    Option.map((required) => ({
      ...required,
      tags: keysOf(required.raw["tags"]),
      nbt: field(value, "nbt", Decode.string),
      damage: field(value, "damage", Decode.number),
      maxDamage: field(value, "maxDamage", Decode.number),
      durability: field(value, "durability", Decode.number),
      lore: Option.getOrElse(field(value, "lore", Decode.strings), () => []),
    })),
  );

const nameOf = (target: string | { readonly name: string }) => (typeof target === "string" ? target : target.name);

const MAX_LIMIT = 2_147_483_647;

const transferArgs = (other: string, { fromSlot, limit, toSlot }: Transfer) =>
  toSlot === undefined ? [other, fromSlot, limit ?? MAX_LIMIT] : [other, fromSlot, limit ?? MAX_LIMIT, toSlot];

export const Inventory = kind(
  "inventory",
  (device): Inventory => ({
    name: device.name,
    size: device.get(Decode.number, "size"),
    list: device.get(Decode.record, "list").pipe(Effect.map((slots) => indexed(slots).flatMap(stackOf))),
    item: (slot) => device.get(Decode.optional(detailOf), "getItemDetail", slot),
    itemLimit: (slot) => device.get(Decode.number, "getItemLimit", slot),
    push: (options) => device.get(Decode.number, "pushItems", ...transferArgs(nameOf(options.to), options)),
    pull: (options) => device.get(Decode.number, "pullItems", ...transferArgs(nameOf(options.from), options)),
  }),
);
