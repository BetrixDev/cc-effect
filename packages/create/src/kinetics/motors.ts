import { Lua } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** A Rotational Speed Controller (`Create_RotationSpeedController`). */
export interface SpeedController {
  readonly name: string;
  /** The speed it drives its output at, in RPM. */
  readonly targetSpeed: Effect.Effect<number, CreateFailure>;
  /** A whole number of RPM from -256 to 256; negative turns the other way. */
  readonly setTargetSpeed: (rpm: number) => Effect.Effect<void, CreateFailure>;
}

/** A Creative Motor (`Create_CreativeMotor`). */
export interface CreativeMotor {
  readonly name: string;
  /** The speed it generates, in RPM. */
  readonly generatedSpeed: Effect.Effect<number, CreateFailure>;
  /** A whole number of RPM from -256 to 256; negative turns the other way. */
  readonly setGeneratedSpeed: (rpm: number) => Effect.Effect<void, CreateFailure>;
}

const setSpeed = (device: CreateDevice, method: string) => (rpm: number) =>
  Math.floor(rpm) === rpm && rpm >= -256 && rpm <= 256
    ? device.run(method, rpm)
    : device.invalid(method, `speed must be a whole number from -256 to 256, got ${rpm}`);

export const SpeedController = createKind("Create_RotationSpeedController", (device): SpeedController => ({
  name: device.name,
  targetSpeed: device.get(Lua.number, "getTargetSpeed"),
  setTargetSpeed: setSpeed(device, "setTargetSpeed"),
}));

export const CreativeMotor = createKind("Create_CreativeMotor", (device): CreativeMotor => ({
  name: device.name,
  generatedSpeed: device.get(Lua.number, "getGeneratedSpeed"),
  setGeneratedSpeed: setSpeed(device, "setGeneratedSpeed"),
}));
