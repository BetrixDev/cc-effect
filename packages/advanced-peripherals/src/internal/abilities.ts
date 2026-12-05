import { Lua } from "@cc-effect/cc";
import type { Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import { attempt, confirm } from "./call.ts";
import type { ApFailure } from "./call.ts";

/** Milliseconds until AP's rate-limited `operation` may run again on this peripheral (0: now). */
export const cooldown = (device: Peripheral.Device, operation: string): Effect.Effect<number, ApFailure> =>
  attempt(device, Lua.number, "getOperationCooldown", operation);

/** A peripheral that burns FE for its bigger operations. */
export interface Fuel {
  readonly level: Effect.Effect<number, Peripheral.PeripheralFailure>;
  readonly max: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /** How fast fuel is burnt: higher burns more per operation for a shorter cooldown. */
  readonly consumptionRate: Effect.Effect<number, Peripheral.PeripheralFailure>;
  readonly setConsumptionRate: (rate: number) => Effect.Effect<void, ApFailure>;
}

export const fuel = (device: Peripheral.Device): Fuel => ({
  level: device.get(Lua.number, "getFuelLevel"),
  max: device.get(Lua.number, "getMaxFuelLevel"),
  consumptionRate: device.get(Lua.number, "getFuelConsumptionRate"),
  setConsumptionRate: (rate) => confirm(device, "setFuelConsumptionRate", rate),
});
