import * as Data from "effect/Data";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { api } from "./internal/api.ts";
import * as Raw from "./Raw.ts";

/** A block position in the world. */
export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * GPS gave no position: there is no wireless modem attached (`no-modem`), or fewer than four GPS
 * hosts answered in time, or their answers didn't agree (`no-answer`).
 */
export class NoGpsFix extends Data.TaggedError("NoGpsFix")<{
  readonly reason: "no-modem" | "no-answer";
  readonly message: string;
}> {}

const noModem = () => new NoGpsFix({ reason: "no-modem", message: "no wireless or ender modem is attached" });

const noAnswer = () =>
  new NoGpsFix({
    reason: "no-answer",
    message: "fewer than 4 GPS hosts answered in time, or their answers disagreed",
  });

const isWireless = (name: string) => {
  if (api.hasType(name, "modem") !== true) {
    return false;
  }

  const [wireless] = api.call(name, "isWireless");

  return wireless === true;
};

const fixOf = (found: ReadonlyArray<unknown>) => {
  const [x, y, z] = found;

  return typeof x === "number" && typeof y === "number" && typeof z === "number"
    ? Effect.succeed<Position>({ x, y, z })
    : Effect.fail(noAnswer());
};

/**
 * Where this computer is, from the GPS hosts in range of a wireless (or ender) modem: `gps.locate`,
 * waiting at most `timeout` (2 seconds if not given) while other fibers keep running.
 */
export const locate = (options?: {
  readonly timeout?: Duration.Input | undefined;
}): Effect.Effect<Position, NoGpsFix> =>
  Effect.suspend(() => {
    if (!api.getNames().some(isWireless)) {
      return Effect.fail(noModem());
    }

    const seconds = Duration.toSeconds(options?.timeout ?? "2 seconds");

    return Raw.call((): ReadonlyArray<unknown> => [...gps.locate(seconds, false)]).pipe(
      Effect.orDie,
      Effect.flatMap(fixOf),
    );
  });
