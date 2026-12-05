import * as Effect from "effect/Effect";
import { api, typesOf } from "../internal/api.ts";
import { device } from "../internal/device.ts";
import { PeripheralNotFound } from "./errors.ts";
import type { Device } from "./kind.ts";

/** Any peripheral, untyped: its types, its methods, and a way to call them. For modded peripherals. */
export interface Generic {
  readonly name: string;
  readonly types: ReadonlyArray<string>;
  readonly methods: ReadonlyArray<string>;
  readonly call: Device["call"];
}

/** The peripheral attached under `name`, whatever it is. */
export const generic = (name: string): Effect.Effect<Generic, PeripheralNotFound> =>
  Effect.suspend(() =>
    api.isPresent(name)
      ? Effect.succeed({
          name,
          types: typesOf(name),
          methods: [...(api.getMethods(name) ?? [])],
          call: device(name).call,
        })
      : Effect.fail(new PeripheralNotFound({ type: "any", peripheral: name })),
  );
