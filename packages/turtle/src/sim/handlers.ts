import type { Lua } from "@cc-effect/cc";
import { turned } from "../pose/geometry.ts";
import type { Direction, Move } from "../types.ts";
import { craft } from "./crafting.ts";
import { numberArg, OK, refuse, towards } from "./results.ts";
import type { Results } from "./results.ts";
import { infoOf, maxOf, same, take } from "./stacks.ts";
import { keyOf } from "./state.ts";
import type { State } from "./state.ts";
import { detailOf, dropInto, give, suckFrom } from "./world.ts";

type Handler = (state: State, args: ReadonlyArray<Lua.LuaValue>) => Results;

/** The simulation's `turtle` functions, by name. */
export interface Handlers {
  readonly [method: string]: Handler | undefined;
}

const turn = (state: State, by: number) => {
  state.facing = turned(state.facing, by);

  return OK;
};

const move = (state: State, direction: Move): Results => {
  const next = towards(state, direction);

  if (next.y > state.height.max) {
    return refuse("Too high to move");
  }

  if (next.y < state.height.min) {
    return refuse("Too low to move");
  }

  if (state.blocks.has(keyOf(next)) || state.entities.has(keyOf(next))) {
    return refuse("Movement obstructed");
  }

  if (state.fuel !== "unlimited") {
    if (state.fuel < 1) {
      return refuse("Out of fuel");
    }

    state.fuel -= 1;
  }

  state.position = next;

  return OK;
};

const toolFor = (state: State, side: Lua.LuaValue) => {
  const sides: ReadonlyArray<"left" | "right"> =
    side === "left" || side === "right" ? [side] : ["left", "right"];

  return sides.some((each) => {
    const name = state.equipped.get(each);

    return name !== undefined && infoOf(state, name).upgrade === "tool";
  });
};

const dig = (state: State, direction: Direction, side: Lua.LuaValue): Results => {
  const key = keyOf(towards(state, direction));
  const block = state.blocks.get(key);

  if (!toolFor(state, side)) {
    return refuse("No tool to dig with");
  }

  if (block === undefined) {
    return refuse("Nothing to dig here");
  }

  if (block.unbreakable === true) {
    return refuse("Cannot break unbreakable block");
  }

  state.blocks.delete(key);

  state.containers.delete(key);

  for (const item of block.drops ?? [{ name: block.name, count: 1 }]) {
    give(state, item);
  }

  return OK;
};

const attack = (state: State, direction: Direction, side: Lua.LuaValue): Results => {
  const key = keyOf(towards(state, direction));

  if (!toolFor(state, side)) {
    return refuse("No tool to attack with");
  }

  if (!state.entities.has(key)) {
    return refuse("Nothing to attack here");
  }

  state.entities.delete(key);

  return OK;
};

const place = (state: State, direction: Direction, text: Lua.LuaValue): Results => {
  const key = keyOf(towards(state, direction));
  const item = state.slots.items.get(state.selected);

  if (item === undefined) {
    return refuse("No items to place");
  }

  if (state.blocks.has(key) || state.entities.has(key)) {
    return refuse("Cannot place block here");
  }

  state.blocks.set(key, { name: item.name, state: typeof text === "string" ? { text } : undefined });

  take(state.slots, state.selected, 1);

  return OK;
};

const inspect = (state: State, direction: Direction): Results => {
  const block = state.blocks.get(keyOf(towards(state, direction)));

  if (block === undefined) {
    return refuse("No block to inspect");
  }

  const tags = Object.fromEntries((block.tags ?? []).map((tag) => [tag, true]));

  return [true, { name: block.name, state: block.state ?? {}, tags }];
};

const compare = (state: State, direction: Direction): Results => {
  const block = state.blocks.get(keyOf(towards(state, direction)));
  const item = state.slots.items.get(state.selected);

  return [block === undefined ? item === undefined : item !== undefined && item.name === block.name];
};

const directed = (
  base: string,
  handle: (state: State, direction: Direction, args: ReadonlyArray<Lua.LuaValue>) => Results,
): Handlers => ({
  [base]: (state, args) => handle(state, "front", args),
  [`${base}Up`]: (state, args) => handle(state, "up", args),
  [`${base}Down`]: (state, args) => handle(state, "down", args),
});

const slotArg = (state: State, value: Lua.LuaValue) => numberArg(value) ?? state.selected;

const transferTo = (state: State, to: number, count: number | undefined): Results => {
  const there = state.slots.items.get(state.selected);
  const target = state.slots.items.get(to);

  if (there === undefined) {
    return refuse("No items to transfer");
  }

  if (target !== undefined && !same(target, there)) {
    return refuse("No space for items");
  }

  const wanted = Math.min(count ?? there.count, there.count);
  const moved = Math.min(wanted, maxOf(state, there.name) - (target?.count ?? 0));

  if (moved === 0) {
    return refuse("No space for items");
  }

  state.slots.items.set(to, { ...there, count: (target?.count ?? 0) + moved });

  take(state.slots, state.selected, moved);

  return OK;
};

const refuel = (state: State, count: number | undefined): Results => {
  const there = state.slots.items.get(state.selected);

  if (there === undefined) {
    return refuse("No items to combust");
  }

  const each = infoOf(state, there.name).fuel;

  if (each === undefined) {
    return refuse("Items not combustible");
  }

  const burnt = Math.min(count ?? there.count, there.count);

  if (state.fuel !== "unlimited" && burnt > 0) {
    state.fuel = Math.min(state.fuelLimit, state.fuel + burnt * each);

    take(state.slots, state.selected, burnt);
  }

  return OK;
};

const equip = (state: State, side: "left" | "right"): Results => {
  const item = state.slots.items.get(state.selected);
  const current = state.equipped.get(side);

  if (item !== undefined && infoOf(state, item.name).upgrade === undefined) {
    return refuse("Not a valid upgrade");
  }

  if (item === undefined) {
    state.equipped.delete(side);
  } else {
    state.equipped.set(side, item.name);

    take(state.slots, state.selected, 1);
  }

  if (current !== undefined) {
    give(state, { name: current, count: 1 });
  }

  return OK;
};

const equippedOn = (state: State, side: "left" | "right"): Results => {
  const name = state.equipped.get(side);

  return [name === undefined ? undefined : { name, count: 1 }];
};

const fuelOf = (state: State, value: number): Lua.LuaValue =>
  state.fuel === "unlimited" ? "unlimited" : value;

/** Every `turtle` function the simulation answers, by name. */
export const HANDLERS: Handlers = {
  forward: (state) => move(state, "forward"),
  back: (state) => move(state, "back"),
  up: (state) => move(state, "up"),
  down: (state) => move(state, "down"),
  turnLeft: (state) => turn(state, -1),
  turnRight: (state) => turn(state, 1),
  ...directed("dig", (state, direction, [side]) => dig(state, direction, side)),
  ...directed("attack", (state, direction, [side]) => attack(state, direction, side)),
  ...directed("place", (state, direction, [text]) => place(state, direction, text)),
  ...directed("detect", (state, direction) => [state.blocks.has(keyOf(towards(state, direction)))]),
  ...directed("inspect", inspect),
  ...directed("compare", compare),
  ...directed("drop", (state, direction, [count]) => dropInto(state, direction, numberArg(count))),
  ...directed("suck", (state, direction, [count]) => suckFrom(state, direction, numberArg(count))),
  select: (state, [slot]) => {
    state.selected = slotArg(state, slot);

    return OK;
  },
  getSelectedSlot: (state) => [state.selected],
  getItemCount: (state, [slot]) => [state.slots.items.get(slotArg(state, slot))?.count ?? 0],
  getItemSpace: (state, [slot]) => {
    const there = state.slots.items.get(slotArg(state, slot));

    return [there === undefined ? 64 : Math.max(0, maxOf(state, there.name) - there.count)];
  },
  getItemDetail: (state, [slot, detailed]) => {
    const there = state.slots.items.get(slotArg(state, slot));

    return [there === undefined ? undefined : detailOf(state, there, detailed === true)];
  },
  transferTo: (state, [to, count]) => transferTo(state, numberArg(to) ?? state.selected, numberArg(count)),
  getFuelLevel: (state) => [fuelOf(state, typeof state.fuel === "number" ? state.fuel : 0)],
  getFuelLimit: (state) => [fuelOf(state, state.fuelLimit)],
  refuel: (state, [count]) => refuel(state, numberArg(count)),
  equipLeft: (state) => equip(state, "left"),
  equipRight: (state) => equip(state, "right"),
  getEquippedLeft: (state) => equippedOn(state, "left"),
  getEquippedRight: (state) => equippedOn(state, "right"),
  craft: (state, [limit]) => craft(state, numberArg(limit)),
};
