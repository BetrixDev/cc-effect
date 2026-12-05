import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Events from "../Events.ts";
import type { ColourName } from "../term/terminal.ts";

/** An analog redstone level outside 0..15. */
export class RedstoneLevelError extends Data.TaggedError("RedstoneLevelError")<{ readonly level: number }> {}

const COLOURS: ReadonlyArray<ColourName> = [
  "white",
  "orange",
  "magenta",
  "lightBlue",
  "yellow",
  "lime",
  "pink",
  "grey",
  "lightGrey",
  "cyan",
  "purple",
  "blue",
  "brown",
  "green",
  "red",
  "black",
];

/** The colours set in a bundled-cable bitmask. */
export const coloursOf = (mask: number): ReadonlySet<ColourName> =>
  new Set(COLOURS.filter((colour) => (mask & colours[colour]) !== 0));

/** A bundled-cable bitmask of these colours. */
export const maskOf = (set: Iterable<ColourName>) =>
  [...new Set(set)].reduce((mask, colour) => mask + colours[colour], 0);

/** `level`, if it is a whole number in 0..15. */
export const checkedLevel = (level: number) =>
  Number.isInteger(level) && level >= 0 && level <= 15
    ? Effect.succeed(level)
    : Effect.fail(new RedstoneLevelError({ level }));

/** Any change to redstone inputs, the computer's or a relay's. */
export const changes: Stream.Stream<true> = Events.stream("redstone").pipe(Stream.map(() => true as const));
