import * as Data from "effect/Data";
import type { Move } from "../types.ts";

/** A block or an entity is in the way. `moved` steps were taken first. */
export class Obstructed extends Data.TaggedError("Obstructed")<{
  readonly direction: Move;
  readonly moved: number;
}> {}

/** The turtle has no fuel left to move. `moved` steps were taken first. */
export class OutOfFuel extends Data.TaggedError("OutOfFuel")<{
  readonly direction: Move;
  readonly moved: number;
}> {}

/**
 * The move would leave the world: past its height limits or its border, or into an unloaded chunk.
 * `message` is CC's reason.
 */
export class WorldLimit extends Data.TaggedError("WorldLimit")<{
  readonly direction: Move;
  readonly moved: number;
  readonly message: string;
}> {}
