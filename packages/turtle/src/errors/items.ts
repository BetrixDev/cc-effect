import * as Data from "effect/Data";
import type { Direction } from "../types.ts";

/**
 * No items to act with: no slot holds a match for `item`, or the slot used (`slot`) is empty.
 * `item` is the id or tag asked for, if any.
 */
export class ItemNotFound extends Data.TaggedError("ItemNotFound")<{
  readonly item?: string | undefined;
  readonly slot?: number | undefined;
}> {}

/** No room for the items: the turtle's inventory, or the inventory it drops into (`direction`). */
export class InventoryFull extends Data.TaggedError("InventoryFull")<{
  readonly direction?: Direction | undefined;
}> {}

/** A block can't be placed there: the space is taken, protected, or the item can't be placed. */
export class CannotPlace extends Data.TaggedError("CannotPlace")<{
  readonly direction: Direction;
  readonly message: string;
}> {}

/** The items in `slot` don't burn. */
export class NotFuel extends Data.TaggedError("NotFuel")<{ readonly slot: number }> {}

/** The turtle ran out of fuel items before reaching `wanted`; it has `level`. */
export class NotEnoughFuel extends Data.TaggedError("NotEnoughFuel")<{
  readonly level: number;
  readonly wanted: number;
}> {}
