import { Lua } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** A Speedometer (`Create_Speedometer`): the speed of the shaft through it. */
export interface Speedometer {
  readonly name: string;
  /** RPM, negative when turning the other way. */
  readonly speed: Effect.Effect<number, CreateFailure>;
  /** The new speed each time it changes; 0 while the network is overstressed. */
  readonly changes: Stream.Stream<number>;
}

/** A Stressometer reading: the network's stress and capacity, or that it is overstressed. */
export type StressReading =
  | { readonly _tag: "Stress"; readonly stress: number; readonly capacity: number }
  | { readonly _tag: "Overstressed" };

/** A Stressometer (`Create_Stressometer`): the stress on its kinetic network. */
export interface Stressometer {
  readonly name: string;
  /** Stress units in use. */
  readonly stress: Effect.Effect<number, CreateFailure>;
  /** Stress units the network's sources give. */
  readonly capacity: Effect.Effect<number, CreateFailure>;
  /** A reading each time the network changes. */
  readonly changes: Stream.Stream<StressReading>;
}

const numberAt = (params: ReadonlyArray<Lua.LuaValue>, index: number) => {
  const value = params[index];

  return typeof value === "number" ? value : undefined;
};

export const Speedometer = createKind("Create_Speedometer", (device): Speedometer => ({
  name: device.name,
  speed: device.get(Lua.number, "getSpeed"),
  changes: device.events("speed_change").pipe(
    Stream.flatMap((params) => {
      const speed = numberAt(params, 0);

      return Stream.fromIterable(speed === undefined ? [] : [speed]);
    }),
  ),
}));

export const Stressometer = createKind("Create_Stressometer", (device): Stressometer => ({
  name: device.name,
  stress: device.get(Lua.number, "getStress"),
  capacity: device.get(Lua.number, "getStressCapacity"),
  changes: Stream.merge(
    device.events("overstressed").pipe(Stream.map((): StressReading => ({ _tag: "Overstressed" }))),
    device.events("stress_change").pipe(
      Stream.flatMap((params) => {
        const stress = numberAt(params, 0);
        const capacity = numberAt(params, 1);

        return Stream.fromIterable(
          stress === undefined || capacity === undefined
            ? []
            : [{ _tag: "Stress" as const, stress, capacity }],
        );
      }),
    ),
  ),
}));
