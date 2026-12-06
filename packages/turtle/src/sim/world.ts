import type { Lua } from "@cc-effect/cc";
import type { Direction } from "../types.ts";
import { OK, refuse, towards } from "./results.ts";
import type { Results } from "./results.ts";
import { groundAt, infoOf, store, take } from "./stacks.ts";
import { keyOf } from "./state.ts";
import type { Slots, State } from "./state.ts";
import type { SimItem } from "./types.ts";

/** Puts items in the turtle from its selected slot on; what doesn't fit falls at its feet. */
export const give = (state: State, item: SimItem) => {
  const left = store(state, state.slots, item, state.selected);

  if (left > 0) {
    store(state, groundAt(state, keyOf(state.position)), { ...item, count: left });
  }
};

/** A Lua table describing an item, as `getItemDetail` gives it. */
export const detailOf = (state: State, item: SimItem, detailed: boolean): Lua.LuaRecord => {
  const basic = { name: item.name, count: item.count, nbt: item.nbt };

  if (!detailed) {
    return basic;
  }

  const info = infoOf(state, item.name);

  return {
    ...basic,
    displayName: info.displayName ?? item.name,
    maxCount: info.maxCount ?? 64,
    tags: Object.fromEntries((info.tags ?? []).map((tag) => [tag, true])),
  };
};

const firstSlot = (slots: Slots) => {
  for (let slot = 1; slot <= slots.size; slot++) {
    if (slots.items.has(slot)) {
      return slot;
    }
  }

  return undefined;
};

/** `suck`: from a container there, else off the ground. */
export const suckFrom = (state: State, direction: Direction, count: number | undefined): Results => {
  const key = keyOf(towards(state, direction));
  const source = state.containers.get(key) ?? groundAt(state, key);
  const slot = firstSlot(source);
  const there = slot === undefined ? undefined : source.items.get(slot);

  if (slot === undefined || there === undefined) {
    return refuse("No items to take");
  }

  const wanted = Math.min(count ?? 64, there.count);
  const left = store(state, state.slots, { ...there, count: wanted }, state.selected);

  if (left === wanted) {
    return refuse("No space for items");
  }

  take(source, slot, wanted - left);

  return OK;
};

/** `drop`: into a container there, else onto the ground. */
export const dropInto = (state: State, direction: Direction, count: number | undefined): Results => {
  const there = state.slots.items.get(state.selected);

  if (there === undefined) {
    return refuse("No items to drop");
  }

  const key = keyOf(towards(state, direction));
  const wanted = Math.min(count ?? there.count, there.count);
  const target = state.containers.get(key) ?? groundAt(state, key);
  const left = store(state, target, { ...there, count: wanted });

  if (left === wanted) {
    return refuse("No space for items");
  }

  take(state.slots, state.selected, wanted - left);

  return OK;
};
