import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import { createKind } from "../internal/call.ts";
import { itemCounts, nineSlots } from "../internal/items.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { ItemCount, SlotItem } from "../types/items.ts";

/** Whether a request is sent when only some of it is in stock (`allowPartial`), or only in full. */
export type RequestMode = "allowPartial" | "strict";

/**
 * A Redstone Requester (`Create_RedstoneRequester`): a stored request, sent to its address each time
 * it is triggered.
 */
export interface RedstoneRequester {
  readonly name: string;
  /** Sends the stored request now. */
  readonly request: Effect.Effect<void, CreateFailure>;
  /** What it requests: its nine slots, empty ones left out. */
  readonly items: Effect.Effect<ReadonlyArray<ItemCount>, CreateFailure>;
  /** Stores a request of up to nine slots; `false` leaves a slot empty. */
  readonly setItems: (items: ReadonlyArray<SlotItem | false>) => Effect.Effect<void, CreateFailure>;
  /** Stores a request for `count` crafts of the recipe laid out in `recipe`'s nine slots. */
  readonly setCraft: (
    count: number,
    recipe: ReadonlyArray<SlotItem | false>,
  ) => Effect.Effect<void, CreateFailure>;
  readonly mode: Effect.Effect<RequestMode, CreateFailure>;
  readonly setMode: (mode: RequestMode) => Effect.Effect<void, CreateFailure>;
  readonly address: Effect.Effect<string, CreateFailure>;
  readonly setAddress: (address: string) => Effect.Effect<void, CreateFailure>;
}

const mode = Lua.map(Lua.literal("allow_partial", "strict"), (value): RequestMode =>
  value === "strict" ? "strict" : "allowPartial",
);

export const RedstoneRequester = createKind("Create_RedstoneRequester", (device): RedstoneRequester => ({
  name: device.name,
  request: device.run("request"),
  items: device.get(itemCounts, "getRequest"),
  setItems: (items) =>
    Effect.flatMap(nineSlots(device, "setRequest", items), (args) => device.spread("setRequest", 9, args)),
  setCraft: (count, recipe) =>
    Math.floor(count) === count && count >= 1
      ? Effect.flatMap(nineSlots(device, "setCraftingRequest", recipe), (slots) => {
          const args: Array<unknown> = [count];

          for (let index = 0; index < 9; index++) {
            args[index + 1] = slots[index];
          }

          return device.spread("setCraftingRequest", 10, args);
        })
      : device.invalid("setCraftingRequest", `count must be a whole number from 1, got ${count}`),
  mode: device.get(mode, "getConfiguration"),
  setMode: (value) => device.run("setConfiguration", value === "strict" ? "strict" : "allow_partial"),
  address: device.get(Lua.string, "getAddress"),
  setAddress: (address) => device.run("setAddress", address),
}));
