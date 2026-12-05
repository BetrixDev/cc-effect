import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import type { LuaValue } from "../internal/lua.ts";
import type { PeripheralFailure } from "./errors.ts";

/**
 * One attached peripheral, by name: what a kind builds its handle from. Every call runs through
 * `Raw.call`, so main-thread methods don't stop other fibers. A `nil` result from a peripheral that
 * is gone fails with `PeripheralDetached`; a thrown error with `PeripheralCallError`.
 */
export interface Device {
  readonly name: string;
  /** Every value the method returned. */
  readonly call: (
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => Effect.Effect<ReadonlyArray<LuaValue>, PeripheralFailure>;
  /** The method's first value, decoded; `PeripheralCallError` when it doesn't decode. */
  readonly get: <A>(
    decode: (value: LuaValue) => Option.Option<A>,
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => Effect.Effect<A, PeripheralFailure>;
  /** Calls the method for its effect. */
  readonly run: (method: string, ...args: ReadonlyArray<unknown>) => Effect.Effect<void, PeripheralFailure>;
  /** CC events of this name whose first parameter is this peripheral's name: the parameters after it. */
  readonly events: (event: string) => Stream.Stream<ReadonlyArray<LuaValue>>;
}

/** A type of peripheral: which CC types it matches, and how to build its handle. */
export interface Kind<A> {
  readonly type: string;
  readonly types: ReadonlyArray<string>;
  readonly accepts: (device: Device) => Effect.Effect<boolean, PeripheralFailure>;
  readonly make: (device: Device) => A;
}

const acceptAll = () => Effect.succeed(true);

/**
 * A kind of peripheral, for `Peripheral.find`, `wrap`, `Service` and the rest: peripherals that
 * have any of `types` (`peripheral.hasType`) and, if given, pass `accepts`.
 */
export const kind = <A>(
  types: string | ReadonlyArray<string>,
  make: (device: Device) => A,
  options?: {
    readonly accepts?: ((device: Device) => Effect.Effect<boolean, PeripheralFailure>) | undefined;
  },
): Kind<A> => {
  const all = typeof types === "string" ? [types] : types;

  return {
    type: all.join(" | "),
    types: all,
    accepts: options?.accepts ?? acceptAll,
    make,
  };
};
