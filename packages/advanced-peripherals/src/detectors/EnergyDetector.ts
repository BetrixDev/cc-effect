import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";

/** An Energy Detector (`energy_detector`): measures, and limits, the FE flowing through it. */
export interface EnergyDetector {
  readonly name: string;
  /** FE per tick flowing through, as of the last tick. */
  readonly transferRate: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /** The most FE per tick it lets through. */
  readonly transferRateLimit: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /** Sets the limit; AP clamps it between 0 and its configured maximum. */
  readonly setTransferRateLimit: (limit: number) => Effect.Effect<void, Peripheral.PeripheralFailure>;
}

export const EnergyDetector = Peripheral.kind(
  ["energy_detector", "energyDetector"],
  (device): EnergyDetector => ({
    name: device.name,
    transferRate: device.get(Lua.number, "getTransferRate"),
    transferRateLimit: device.get(Lua.number, "getTransferRateLimit"),
    setTransferRateLimit: (limit) => device.run("setTransferRateLimit", limit),
  }),
);
