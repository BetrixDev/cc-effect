import type { CannotPlace, InventoryFull, ItemNotFound } from "./items.ts";
import type { Obstructed, OutOfFuel, WorldLimit } from "./movement.ts";
import type { NoTool, TurtleActionFailed, Unbreakable } from "./tools.ts";

/** What a move can fail with. */
export type MoveError = Obstructed | OutOfFuel | WorldLimit | TurtleActionFailed;

/** What digging can fail with. Nothing to dig is not a failure: `dig` gives `false`. */
export type DigError = NoTool | Unbreakable | TurtleActionFailed;

/** What placing can fail with. */
export type PlaceError = ItemNotFound | CannotPlace | TurtleActionFailed;

/** What dropping can fail with. */
export type DropError = ItemNotFound | InventoryFull | TurtleActionFailed;
