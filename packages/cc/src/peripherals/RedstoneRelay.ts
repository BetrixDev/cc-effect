import * as Effect from "effect/Effect";
import type * as Stream from "effect/Stream";
import * as Decode from "../internal/decode.ts";
import { changes, checkedLevel, coloursOf, maskOf } from "../internal/redstone.ts";
import type { RedstoneLevelError } from "../internal/redstone.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";
import type { ColourName } from "../term/terminal.ts";

export { RedstoneLevelError } from "../internal/redstone.ts";

/** A side of a computer or relay. */
export type Side = "top" | "bottom" | "left" | "right" | "front" | "back";

/**
 * Redstone on six sides: on/off, analog levels 0..15, and bundled cables as sets of colours. `E` is
 * what reading or writing can fail with: nothing for the computer's own sides, `PeripheralFailure`
 * for a relay.
 */
export interface RedstoneSides<E> {
  readonly input: (side: Side) => Effect.Effect<boolean, E>;
  readonly output: (side: Side) => Effect.Effect<boolean, E>;
  readonly setOutput: (side: Side, on: boolean) => Effect.Effect<void, E>;
  readonly analogInput: (side: Side) => Effect.Effect<number, E>;
  readonly analogOutput: (side: Side) => Effect.Effect<number, E>;
  readonly setAnalogOutput: (side: Side, level: number) => Effect.Effect<void, E | RedstoneLevelError>;
  readonly bundledInput: (side: Side) => Effect.Effect<ReadonlySet<ColourName>, E>;
  readonly bundledOutput: (side: Side) => Effect.Effect<ReadonlySet<ColourName>, E>;
  readonly setBundledOutput: (side: Side, colours: Iterable<ColourName>) => Effect.Effect<void, E>;
  /** `true` each time any redstone input changes (CC's `redstone` event doesn't say which). */
  readonly changes: Stream.Stream<true>;
}

/** A redstone relay (`redstone_relay`). */
export interface RedstoneRelay extends RedstoneSides<PeripheralFailure> {
  readonly name: string;
}

const relay = (device: Device): RedstoneRelay => ({
  name: device.name,
  input: (side) => device.get(Decode.boolean, "getInput", side),
  output: (side) => device.get(Decode.boolean, "getOutput", side),
  setOutput: (side, on) => device.run("setOutput", side, on),
  analogInput: (side) => device.get(Decode.number, "getAnalogInput", side),
  analogOutput: (side) => device.get(Decode.number, "getAnalogOutput", side),
  setAnalogOutput: (side, level) =>
    Effect.flatMap(checkedLevel(level), (checked) => device.run("setAnalogOutput", side, checked)),
  bundledInput: (side) => Effect.map(device.get(Decode.number, "getBundledInput", side), coloursOf),
  bundledOutput: (side) => Effect.map(device.get(Decode.number, "getBundledOutput", side), coloursOf),
  setBundledOutput: (side, set) => device.run("setBundledOutput", side, maskOf(set)),
  changes,
});

export const RedstoneRelay = kind("redstone_relay", relay);
