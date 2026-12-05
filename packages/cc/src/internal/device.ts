import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Events from "../Events.ts";
import { PeripheralCallError, PeripheralDetached } from "../peripheral/errors.ts";
import type { Device } from "../peripheral/kind.ts";
import * as Raw from "../Raw.ts";
import { api } from "./api.ts";
import type { LuaRecord, LuaValue } from "./lua.ts";

const isObject = (value: unknown): value is LuaRecord => typeof value === "object" && value !== null;

export const toLua = (value: unknown): LuaValue =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" || isObject(value)
    ? value
    : undefined;

const detachedOr = (name: string, failure: PeripheralCallError) =>
  api.isPresent(name) ? failure : new PeripheralDetached({ peripheral: name });

/** A `Device` for the peripheral attached (now or later) under `name`. */
export const device = (name: string): Device => {
  const call = (method: string, ...args: ReadonlyArray<unknown>) =>
    Raw.call(() => [...api.call(name, method, ...args)]).pipe(
      Effect.catchTag("RawCallError", (error) =>
        Effect.fail(
          detachedOr(name, new PeripheralCallError({ peripheral: name, method, message: error.message })),
        ),
      ),
      Effect.flatMap((results) =>
        results[0] === undefined && !api.isPresent(name)
          ? Effect.fail(new PeripheralDetached({ peripheral: name }))
          : Effect.succeed<ReadonlyArray<LuaValue>>(results),
      ),
    );

  return {
    name,
    call,
    get: (decode, method, ...args) =>
      Effect.flatMap(call(method, ...args), ([first]) =>
        Effect.fromOption(decode(first)).pipe(
          Effect.mapError(
            () =>
              new PeripheralCallError({
                peripheral: name,
                method,
                message: `unexpected result: ${textutils.serialise(first, { compact: true })}`,
              }),
          ),
        ),
      ),
    run: (method, ...args) => Effect.asVoid(call(method, ...args)),
    events: (event) =>
      Events.stream(event).pipe(
        Stream.filter(([, first]) => first === name),
        Stream.map(([, , ...rest]) => rest.map(toLua)),
      ),
  };
};
