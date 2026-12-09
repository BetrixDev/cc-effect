import { Lua, Peripheral, Raw } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import { CreateError, CreateInvalidArgument } from "../types/errors.ts";
import type { CreateFailure, CreateReason } from "../types/errors.ts";

const reasons: ReadonlyArray<CreateReason> = [
  "station is not connected to a track",
  "there is no train present",
  "station must be in assembly mode",
  "station must not be in assembly mode",
  "failed to assemble train",
  "failed to enter assembly mode",
  "failed to exit assembly mode",
  "could not disassemble train",
  "could not set station name",
  "train doesn't have a schedule",
  "Schedule must have at least one entry",
  "no signal",
  "cursor position must be larger then 0",
  "TableCloth is not a shop!",
  "Tablecloth isn't empty.",
  "Package is not editable",
];

const reasonOf = (message: string) => reasons.find((reason) => message.endsWith(reason));

/** A value a Create call takes as an argument: what CC turns into Lua. */
export type LuaArgument =
  | string
  | number
  | boolean
  | undefined
  | { readonly [key: string]: LuaArgument }
  | ReadonlyArray<LuaArgument>;

/** `CreateError` for a message Create throws, the same `PeripheralCallError` otherwise. */
export const classify = (error: Peripheral.PeripheralFailure): Peripheral.PeripheralFailure | CreateError => {
  if (error._tag !== "PeripheralCallError") {
    return error;
  }

  const reason = reasonOf(error.message);

  return reason === undefined
    ? error
    : new CreateError({ peripheral: error.peripheral, method: error.method, reason });
};

/** A `Peripheral.Device` whose calls fail with `CreateError` for Create's own errors. */
export interface CreateDevice {
  readonly name: string;
  readonly call: (
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => Effect.Effect<ReadonlyArray<Lua.LuaValue>, CreateFailure>;
  readonly get: <A>(
    decode: (value: Lua.LuaValue) => Option.Option<A>,
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => Effect.Effect<A, CreateFailure>;
  readonly run: (method: string, ...args: ReadonlyArray<unknown>) => Effect.Effect<void, CreateFailure>;
  /** Every value the method returned, decoded together. */
  readonly getAll: <A>(
    decode: (values: ReadonlyArray<Lua.LuaValue>) => Option.Option<A>,
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => Effect.Effect<A, CreateFailure>;
  /** Calls `method` with exactly `count` arguments, so a `nil` among them reaches Create as an empty slot. */
  readonly spread: (
    method: string,
    count: number,
    args: Array<unknown>,
  ) => Effect.Effect<void, CreateFailure>;
  readonly events: (event: string) => Stream.Stream<ReadonlyArray<Lua.LuaValue>>;
  readonly invalid: (method: string, message: string) => Effect.Effect<never, CreateInvalidArgument>;
}

/** Wraps a device for a Create peripheral. */
export const createDevice = (device: Peripheral.Device): CreateDevice => ({
  name: device.name,
  call: (method, ...args) => Effect.mapError(device.call(method, ...args), classify),
  get: (decode, method, ...args) => Effect.mapError(device.get(decode, method, ...args), classify),
  run: (method, ...args) => Effect.mapError(device.run(method, ...args), classify),
  getAll: (decode, method, ...args) =>
    Effect.flatMap(Effect.mapError(device.call(method, ...args), classify), (values) =>
      Effect.fromOption(decode(values)).pipe(
        Effect.mapError(
          () =>
            new Peripheral.PeripheralCallError({
              peripheral: device.name,
              method,
              message: `unexpected result: ${values.map(Lua.show).join(", ")}`,
            }),
        ),
      ),
    ),
  spread: (method, count, args) =>
    Raw.call(() => {
      peripheral.call(device.name, method, ...table.unpack(args, 1, count));
    }).pipe(
      Effect.mapError((error) =>
        classify(
          new Peripheral.PeripheralCallError({ peripheral: device.name, method, message: error.message }),
        ),
      ),
    ),
  events: device.events,
  invalid: (method, message) =>
    Effect.fail(new CreateInvalidArgument({ peripheral: device.name, method, message })),
});

/** `Peripheral.kind` for a Create peripheral: `make` gets a `CreateDevice`. */
export const createKind = <A>(type: string, make: (device: CreateDevice) => A): Peripheral.Kind<A> =>
  Peripheral.kind(type, (device) => make(createDevice(device)));
