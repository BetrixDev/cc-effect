import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";

/** Another computer or a turtle, next to this one or on its wired network (`computer`, `turtle`). */
export interface Computer {
  readonly name: string;
  readonly id: Effect.Effect<number, PeripheralFailure>;
  readonly label: Effect.Effect<Option.Option<string>, PeripheralFailure>;
  readonly isOn: Effect.Effect<boolean, PeripheralFailure>;
  readonly turnOn: Effect.Effect<void, PeripheralFailure>;
  readonly shutdown: Effect.Effect<void, PeripheralFailure>;
  readonly reboot: Effect.Effect<void, PeripheralFailure>;
}

export const Computer = kind(
  ["computer", "turtle"],
  (device): Computer => ({
    name: device.name,
    id: device.get(Decode.number, "getID"),
    label: device.get(Decode.optional(Decode.string), "getLabel"),
    isOn: device.get(Decode.boolean, "isOn"),
    turnOn: device.run("turnOn"),
    shutdown: device.run("shutdown"),
    reboot: device.run("reboot"),
  }),
);
