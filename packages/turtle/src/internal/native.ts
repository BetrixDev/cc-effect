import { Raw } from "@cc-effect/cc";
import type { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import { NotATurtle } from "../errors/tools.ts";

/**
 * The turtle API a `Turtle` drives: calls a `turtle` function by name, giving every value it
 * returned. The real one calls the `turtle` global; `TurtleSim` answers from a simulated world.
 */
export interface Native {
  readonly call: (
    method: string,
    args: ReadonlyArray<Lua.LuaValue>,
  ) => Effect.Effect<ReadonlyArray<Lua.LuaValue>>;
}

type NativeFunction = (
  this: void,
  ...args: ReadonlyArray<Lua.LuaValue>
) => LuaMultiReturn<Array<Lua.LuaValue>>;

interface TurtleGlobal {
  readonly [method: string]: NativeFunction | undefined;
}

const isTable = (value: unknown): value is TurtleGlobal => typeof value === "object" && value !== null;

const missing = (method: string) =>
  Effect.die(new Error(`turtle.${method} doesn't exist in this version of CC: Tweaked`));

/** The `turtle` global of the computer this runs on, or `NotATurtle`. */
export const real: Effect.Effect<Native, NotATurtle> = Effect.suspend(() => {
  const found: unknown = turtle;

  if (!isTable(found)) {
    return Effect.fail(new NotATurtle());
  }

  return Effect.succeed<Native>({
    call: (method, args) => {
      const run = found[method];

      return run === undefined
        ? missing(method)
        : Effect.orDie(Raw.call((): ReadonlyArray<Lua.LuaValue> => [...run(...args)]));
    },
  });
});
