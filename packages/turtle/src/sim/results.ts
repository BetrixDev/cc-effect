import type { Gps, Lua } from "@cc-effect/cc";
import type { Direction, Move } from "../types.ts";
import { stepped } from "../pose/geometry.ts";
import type { State } from "./state.ts";

export type Results = ReadonlyArray<Lua.LuaValue>;

export const OK: Results = [true];

export const refuse = (reason: string): Results => [false, reason];

export const numberArg = (value: Lua.LuaValue) => (typeof value === "number" ? value : undefined);

/** The position one step from the turtle. */
export const towards = (state: State, direction: Direction | Move): Gps.Position =>
  stepped({ position: state.position, facing: state.facing }, direction === "front" ? "forward" : direction);
