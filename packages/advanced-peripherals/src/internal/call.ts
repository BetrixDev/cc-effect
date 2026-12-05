import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import { ApCooldown, ApError } from "../types/errors.ts";

/** What a call on an AP peripheral can fail with. */
export type ApFailure = Peripheral.PeripheralFailure | ApError | ApCooldown;

const unexpected = (peripheral: string, method: string, value: Lua.LuaValue) =>
  new Peripheral.PeripheralCallError({
    peripheral,
    method,
    message: `unexpected result: ${Lua.show(value)}`,
  });

/** `ApCooldown` for AP's "<operation> is on cooldown", `ApError` for any other reason. */
export const failure = (peripheral: string, method: string, reason: string): ApError | ApCooldown => {
  const [operation] = string.match(reason, "^(%S+) is on cooldown$");

  return operation === undefined
    ? new ApError({ peripheral, method, reason })
    : new ApCooldown({ peripheral, method, operation });
};

/** Decodes `value`, or fails with `PeripheralCallError` showing what came back. */
export const decodeOr = <A>(
  peripheral: string,
  method: string,
  decode: Lua.Decoder<A>,
  value: Lua.LuaValue,
): Effect.Effect<A, Peripheral.PeripheralCallError> =>
  Effect.fromOption(decode(value)).pipe(Effect.mapError(() => unexpected(peripheral, method, value)));

/**
 * Calls an AP method that reports failure in its second value: `nil, reason`, but also
 * `0, "NOT_CONNECTED"` or `false, "NOT_SAME_DIMENSION"`. A string second value fails the call with
 * `ApError` (or `ApCooldown`); otherwise the first value is decoded.
 */
export const attempt = <A>(
  device: Peripheral.Device,
  decode: Lua.Decoder<A>,
  method: string,
  ...args: ReadonlyArray<unknown>
): Effect.Effect<A, ApFailure> =>
  Effect.flatMap(device.call(method, ...args), ([first, second]): Effect.Effect<A, ApFailure> =>
    typeof second === "string"
      ? Effect.fail(failure(device.name, method, second))
      : decodeOr(device.name, method, decode, first),
  );

/** `attempt` for methods that return `true` on success: void. */
export const confirm = (
  device: Peripheral.Device,
  method: string,
  ...args: ReadonlyArray<unknown>
): Effect.Effect<void, ApFailure> => Effect.asVoid(attempt(device, Lua.unknown, method, ...args));

/**
 * Positional Lua arguments: `values` up to the last one that is defined, so AP reads the rest as
 * absent. Callers fill any earlier gap with AP's default: a `nil` inside a Lua table makes its
 * length, and so the arguments passed, undefined.
 */
export const positional = (...values: ReadonlyArray<unknown>): ReadonlyArray<unknown> => {
  let last = values.length - 1;

  while (last >= 0 && values[last] === undefined) {
    last--;
  }

  return values.slice(0, last + 1);
};
