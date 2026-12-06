import type { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";
import { CannotPlace, InventoryFull, ItemNotFound } from "../errors/items.ts";
import { Obstructed, OutOfFuel, WorldLimit } from "../errors/movement.ts";
import { NoTool, TurtleActionFailed, Unbreakable } from "../errors/tools.ts";
import type { Direction, Move } from "../types.ts";

/** Why a `turtle` function that returns `ok, reason` refused; `None` when it succeeded. */
export const refusal = (results: ReadonlyArray<Lua.LuaValue>): Option.Option<string> => {
  if (results[0] === true) {
    return Option.none();
  }

  const reason = results[1];

  return Option.some(typeof reason === "string" ? reason : "Unknown failure");
};

const WORLD_LIMITS = new Set([
  "Cannot leave the world",
  "Too high to move",
  "Too low to move",
  "Cannot pass the world border",
  "Cannot leave loaded world",
]);

export const moveFailure = (direction: Move, moved: number, reason: string) => {
  if (reason === "Movement obstructed" || reason === "Cannot enter protected area") {
    return new Obstructed({ direction, moved });
  }

  if (reason === "Out of fuel") {
    return new OutOfFuel({ direction, moved });
  }

  return WORLD_LIMITS.has(reason)
    ? new WorldLimit({ direction, moved, message: reason })
    : new TurtleActionFailed({ action: direction, message: reason });
};

const UNBREAKABLE = new Set([
  "Cannot break unbreakable block",
  "Cannot break protected block",
  "Cannot break block with this tool",
]);

export const toolFailure = (
  action: "dig" | "attack",
  direction: Direction,
  tool: "left" | "right" | undefined,
  reason: string,
) => {
  if (reason.startsWith("No tool")) {
    return new NoTool({ action, tool });
  }

  return UNBREAKABLE.has(reason)
    ? new Unbreakable({ direction, message: reason })
    : new TurtleActionFailed({ action, message: reason });
};

/** Why moving items (`drop`, `suck`, `transferTo`) failed. */
export const itemFailure = (
  action: string,
  direction: Direction | undefined,
  slot: number,
  reason: string,
) => {
  if (reason.startsWith("No items")) {
    return new ItemNotFound({ slot });
  }

  return reason === "No space for items"
    ? new InventoryFull({ direction })
    : new TurtleActionFailed({ action, message: reason });
};

export const placeFailure = (direction: Direction, slot: number, reason: string) => {
  if (reason.startsWith("No items")) {
    return new ItemNotFound({ slot });
  }

  return reason.startsWith("Cannot place")
    ? new CannotPlace({ direction, message: reason })
    : new TurtleActionFailed({ action: "place", message: reason });
};
