import type * as Effect from "effect/Effect";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";

/** Energy storage (`energy_storage`): batteries and cells from any mod, in FE. Every call yields a tick. */
export interface EnergyStorage {
  readonly name: string;
  readonly energy: Effect.Effect<number, PeripheralFailure>;
  readonly capacity: Effect.Effect<number, PeripheralFailure>;
}

export const EnergyStorage = kind(
  "energy_storage",
  (device): EnergyStorage => ({
    name: device.name,
    energy: device.get(Decode.number, "getEnergy"),
    capacity: device.get(Decode.number, "getEnergyCapacity"),
  }),
);
