import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";

/** A compass direction. */
export type Facing = "north" | "south" | "east" | "west";

/**
 * A Compass turtle upgrade (`compass`): which way the turtle faces, without GPS. An automata core's
 * `place` needs one on the turtle's other side.
 */
export interface Compass {
  readonly name: string;
  readonly facing: Effect.Effect<Facing, Peripheral.PeripheralFailure>;
}

export const Compass = Peripheral.kind(
  "compass",
  (device): Compass => ({
    name: device.name,
    facing: device.get(Lua.literal("north", "south", "east", "west"), "getFacing"),
  }),
);

/**
 * A Chunky turtle upgrade (`chunky`): keeps the turtle's chunk loaded while it is equipped. It has
 * no methods; finding one tells you chunk loading is on.
 */
export interface Chunky {
  readonly name: string;
}

export const Chunky = Peripheral.kind("chunky", (device): Chunky => ({ name: device.name }));
