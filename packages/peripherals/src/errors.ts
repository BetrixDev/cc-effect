import type { Peripheral } from "@cc-effect/cc";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";

/** No player by that name or UUID: never seen by the Stats Reader, or unknown to the server. */
export class UnknownPlayer extends Data.TaggedError("UnknownPlayer")<{
  readonly peripheral: string;
  readonly player: string;
}> {}

/** No stat type by that id, or the server config hides it. */
export class UnknownStatType extends Data.TaggedError("UnknownStatType")<{
  readonly peripheral: string;
  readonly type: string;
}> {}

/** No scoreboard objective by that name. */
export class UnknownObjective extends Data.TaggedError("UnknownObjective")<{
  readonly peripheral: string;
  readonly objective: string;
}> {}

/** What a call on a CC: Effect peripheral can fail with. */
export type PeripheralsFailure =
  | Peripheral.PeripheralFailure
  | UnknownPlayer
  | UnknownStatType
  | UnknownObjective;

const subject = (message: string, prefix: string) => {
  const at = message.indexOf(prefix);

  return at < 0 ? undefined : message.slice(at + prefix.length);
};

const refine = (peripheral: string, error: Peripheral.PeripheralFailure): PeripheralsFailure => {
  if (error._tag !== "PeripheralCallError") {
    return error;
  }

  const player = subject(error.message, "unknown player: ");

  const type =
    subject(error.message, "unknown stat type: ") ?? subject(error.message, "stat type not available: ");

  const objective = subject(error.message, "unknown objective: ");

  return player !== undefined
    ? new UnknownPlayer({ peripheral, player })
    : type !== undefined
      ? new UnknownStatType({ peripheral, type })
      : objective !== undefined
        ? new UnknownObjective({ peripheral, objective })
        : error;
};

/** Turns the mod's thrown "unknown …" errors into tagged failures. */
export const refined =
  (peripheral: string) =>
  <A>(self: Effect.Effect<A, Peripheral.PeripheralFailure>): Effect.Effect<A, PeripheralsFailure> =>
    Effect.mapError(self, (error) => refine(peripheral, error));
