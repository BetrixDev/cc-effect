import type { Slots, State } from "./state.ts";
import type { SimItem, SimItemInfo } from "./types.ts";

const TOOLS = ["_pickaxe", "_axe", "_shovel", "_hoe", "_sword"];

export const infoOf = (state: State, name: string): SimItemInfo => {
  const known = state.items[name];

  if (known !== undefined) {
    return known;
  }

  return TOOLS.some((suffix) => name.endsWith(suffix)) ? { upgrade: "tool", maxCount: 1 } : {};
};

export const maxOf = (state: State, name: string) => infoOf(state, name).maxCount ?? 64;

export const same = (a: SimItem, b: SimItem) => a.name === b.name && a.nbt === b.nbt;

/**
 * Stores `item` the way CC does, from slot `start` round to the start again, merging into stacks of
 * the same item and filling empty slots: the count that didn't fit.
 */
export const store = (state: State, slots: Slots, item: SimItem, start = 1) => {
  let left = item.count;

  for (let offset = 0; offset < slots.size && left > 0; offset++) {
    const slot = ((start - 1 + offset) % slots.size) + 1;
    const there = slots.items.get(slot);
    const room = maxOf(state, item.name) - (there === undefined ? 0 : there.count);

    if ((there === undefined || same(there, item)) && room > 0) {
      const moved = Math.min(room, left);

      slots.items.set(slot, { ...item, count: (there?.count ?? 0) + moved });

      left -= moved;
    }
  }

  return left;
};

/** Takes `count` from `slot`, emptying it when none are left. */
export const take = (slots: Slots, slot: number, count: number) => {
  const there = slots.items.get(slot);

  if (there !== undefined && there.count > count) {
    slots.items.set(slot, { ...there, count: there.count - count });
  } else {
    slots.items.delete(slot);
  }
};

/** A pile of dropped items at a position, made when first needed. */
export const groundAt = (state: State, key: string) => {
  const found = state.ground.get(key);

  if (found !== undefined) {
    return found;
  }

  const made: Slots = { size: 1024, items: new Map() };

  state.ground.set(key, made);

  return made;
};
