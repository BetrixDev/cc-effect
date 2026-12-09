import { Lua } from "@cc-effect/cc";
import type { ItemDetail, Stack } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { ItemCount, SlotItem } from "../types/items.ts";
import type { CreateDevice } from "./call.ts";
import type { CreateInvalidArgument } from "../types/errors.ts";

/** One of Create's item tables (`name` and `count`, with any detail CC adds). */
export const itemCount: Lua.Decoder<ItemCount> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    raw: Lua.record(value),
    name: get("name", Lua.string),
    count: get("count", Lua.number),
  }).pipe(Option.map((item) => ({ ...item, nbt: get("nbt", Lua.string) })));
};

/** `list()` of an inventory Create wraps: a table of slots to items, as stacks in slot order. */
export const slots: Lua.Decoder<ReadonlyArray<Stack>> = (value) =>
  Lua.isRecord(value)
    ? Option.all(
        Lua.indexed(value).map(([slot, item]) =>
          Option.map(itemCount(item), ({ name, count, nbt }): Stack => ({ slot, name, count, nbt })),
        ),
      )
    : Option.none();

/** A list of Create item tables, holes skipped. */
export const itemCounts: Lua.Decoder<ReadonlyArray<ItemCount>> = Lua.array(itemCount);

/** `getItemDetail(slot)`: `None` for an empty slot. */
export const detail: Lua.Decoder<Option.Option<ItemDetail>> = (value) =>
  value === undefined ? Option.some(Option.none()) : Option.map(Lua.itemDetail(value), Option.some);

const itemTable = (item: SlotItem) =>
  typeof item === "string" ? { name: item, count: 1 } : { name: item.name, count: item.count ?? 1 };

/**
 * Nine slots for a request or a shop as Lua arguments: an item table per slot, `nil` for an empty
 * one (`false`). Fails on more than nine, or a count outside 1 to 256.
 */
export const nineSlots = (
  device: CreateDevice,
  method: string,
  items: ReadonlyArray<SlotItem | false>,
): Effect.Effect<Array<unknown>, CreateInvalidArgument> => {
  if (items.length > 9) {
    return device.invalid(method, `at most 9 slots, got ${items.length}`);
  }

  const args: Array<unknown> = [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index];

    if (item !== undefined && item !== false) {
      const table = itemTable(item);

      if (table.count < 1 || table.count > 256 || Math.floor(table.count) !== table.count) {
        return device.invalid(method, `count for ${table.name} must be a whole number from 1 to 256`);
      }

      args[index] = table;
    }
  }

  return Effect.succeed(args);
};
