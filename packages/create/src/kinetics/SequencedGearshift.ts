import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** How a Sequenced Gearshift runs one instruction. */
export interface GearshiftOptions {
  /** Twice the input speed. */
  readonly fast?: boolean | undefined;
  /** Wait until it is done (the default), or return once it starts. */
  readonly wait?: boolean | undefined;
}

/**
 * A Sequenced Gearshift (`Create_SequencedGearshift`). Each call replaces its sequence with one
 * instruction and runs it; a negative amount turns the other way.
 */
export interface SequencedGearshift {
  readonly name: string;
  /** Turns its output by a whole number of degrees. */
  readonly rotate: (degrees: number, options?: GearshiftOptions) => Effect.Effect<void, CreateFailure>;
  /** Turns its output far enough to move a piston, pulley or gantry a whole number of blocks. */
  readonly move: (blocks: number, options?: GearshiftOptions) => Effect.Effect<void, CreateFailure>;
  readonly isRunning: Effect.Effect<boolean, CreateFailure>;
}

const instruction =
  (device: CreateDevice, method: string, isRunning: Effect.Effect<boolean, CreateFailure>) =>
  (amount: number, options?: GearshiftOptions) => {
    if (Math.floor(amount) !== amount) {
      return device.invalid(method, `amount must be a whole number, got ${amount}`);
    }

    const modifier = (amount < 0 ? -1 : 1) * (options?.fast === true ? 2 : 1);

    const started = device.run(method, Math.abs(amount), modifier);

    const done = Effect.sleep("50 millis").pipe(
      Effect.andThen(isRunning),
      Effect.repeat({ while: (running) => running }),
      Effect.asVoid,
    );

    return options?.wait === false ? started : Effect.andThen(started, done);
  };

export const SequencedGearshift = createKind("Create_SequencedGearshift", (device): SequencedGearshift => {
  const isRunning = device.get(Lua.boolean, "isRunning");

  return {
    name: device.name,
    rotate: instruction(device, "rotate", isRunning),
    move: instruction(device, "move", isRunning),
    isRunning,
  };
});
