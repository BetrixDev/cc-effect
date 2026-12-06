import type { Gps } from "@cc-effect/cc";
import type { ItemMatch } from "../types.ts";

/** Which way the turtle faces: north is -z, east is +x. */
export type Facing = "north" | "east" | "south" | "west";

/** Where the turtle is and which way it faces. */
export interface Location {
  readonly position: Gps.Position;
  readonly facing: Facing;
}

/** An axis of the world. */
export type Axis = "x" | "y" | "z";

/** How `goTo` gets past what's in its way. */
export interface GoToOptions {
  /** Dig through blocks (false if not given): needs a tool. */
  readonly dig?: boolean | undefined;
  /** Attack mobs in the way (true if not given). */
  readonly attack?: boolean | undefined;
  /**
   * The axes to close in order of preference. If not given: up first when the target is higher,
   * else across first, then down.
   */
  readonly order?: ReadonlyArray<Axis> | undefined;
  /** How many times to clear the way for one step, for falling gravel and mobs (10 if not given). */
  readonly retries?: number | undefined;
  /**
   * Items it may burn when the fuel won't cover the trip (`"#minecraft:coals"`, say). If not given,
   * a trip the fuel won't cover fails with `NotEnoughFuel` before the turtle moves.
   */
  readonly refuel?: ItemMatch | undefined;
}

/** How the `Pose` layer finds out where the turtle starts. */
export interface PoseOptions {
  /**
   * Saves the location to this file at every move, and starts from it when the program runs again.
   * A move cut off by a reboot is resolved from the fuel level (each move burns one), or by GPS
   * when fuel is unlimited and `gps` is set.
   */
  readonly file?: string | undefined;
  /** Where the turtle is, if nothing was saved: 0, 0, 0 facing north if not given (and no `gps`). */
  readonly start?: Location | undefined;
  /** Asks GPS (taking a step to learn the facing) when nothing was saved and no `start` is given. */
  readonly gps?: boolean | undefined;
}
