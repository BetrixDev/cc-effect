import { Lua } from "@cc-effect/cc";
import type { ItemDetail } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { createKind } from "../internal/call.ts";
import { itemCounts, nineSlots } from "../internal/items.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { ItemCount, SlotItem } from "../types/items.ts";

/** What a shop charges: `count` of `item` (`None` while no price is set). */
export interface Price {
  readonly item: Option.Option<ItemDetail>;
  readonly count: number;
}

/**
 * A Table Cloth (`Create_TableClothShop`). With a price tag on it, it is a shop: players pay at it
 * and its stock ticker sends the wares to its address. Calls other than `isShop` fail with
 * `CreateError` "TableCloth is not a shop!" on a plain table cloth.
 */
export interface TableClothShop {
  readonly name: string;
  readonly isShop: Effect.Effect<boolean, CreateFailure>;
  readonly address: Effect.Effect<string, CreateFailure>;
  readonly setAddress: (address: string) => Effect.Effect<void, CreateFailure>;
  readonly price: Effect.Effect<Price, CreateFailure>;
  /** Charges `count` (1 to 100) of `item`, a registry name. */
  readonly setPrice: (item: string, count: number) => Effect.Effect<void, CreateFailure>;
  /** What a purchase sends. */
  readonly wares: Effect.Effect<ReadonlyArray<ItemCount>, CreateFailure>;
  /**
   * Sets up to nine slots of wares; `false` leaves a slot empty. Fails with `CreateError`
   * "Tablecloth isn't empty." while items are displayed on it by hand.
   */
  readonly setWares: (items: ReadonlyArray<SlotItem | false>) => Effect.Effect<void, CreateFailure>;
}

const priceItem: Lua.Decoder<Option.Option<ItemDetail>> = (value) =>
  Option.map(Lua.itemDetail(value), (item) =>
    item.name === "minecraft:air" ? Option.none() : Option.some(item),
  );

export const TableClothShop = createKind("Create_TableClothShop", (device): TableClothShop => ({
  name: device.name,
  isShop: device.get(Lua.boolean, "isShop"),
  address: device.get(Lua.string, "getAddress"),
  setAddress: (address) => device.run("setAddress", address),
  price: Effect.all({
    item: device.get(priceItem, "getPriceTagItem"),
    count: device.get(Lua.number, "getPriceTagCount"),
  }),
  setPrice: (item, count) =>
    Math.floor(count) === count && count >= 1 && count <= 100
      ? Effect.andThen(device.run("setPriceTagItem", item), device.run("setPriceTagCount", count))
      : device.invalid("setPriceTagCount", `count must be a whole number from 1 to 100, got ${count}`),
  wares: device.get(itemCounts, "getWares"),
  setWares: (items) =>
    Effect.flatMap(nineSlots(device, "setWares", items), (args) => device.spread("setWares", 9, args)),
}));
