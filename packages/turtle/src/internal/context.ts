import { Lua } from "@cc-effect/cc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import * as Semaphore from "effect/Semaphore";
import type { Direction } from "../types.ts";
import type { Native } from "./native.ts";
import { refusal } from "./reasons.ts";

/** What every part of a `Turtle` is built from. */
export interface Ctx {
  readonly call: (
    method: string,
    ...args: ReadonlyArray<Lua.LuaValue>
  ) => Effect.Effect<ReadonlyArray<Lua.LuaValue>>;
  /** The first value, decoded; a result that doesn't decode is a defect. */
  readonly get: <A>(
    decode: Lua.Decoder<A>,
    method: string,
    ...args: ReadonlyArray<Lua.LuaValue>
  ) => Effect.Effect<A>;
  /** Calls a function that returns `ok, reason`: the reason it refused, if it did. */
  readonly attempt: (
    method: string,
    ...args: ReadonlyArray<Lua.LuaValue>
  ) => Effect.Effect<Option.Option<string>>;
  /** Runs `effect` while no other fiber drives the turtle; re-entrant. */
  readonly locked: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

const Holding = Context.Reference<boolean>("@cc-effect/turtle/Holding", { defaultValue: () => false });

const unexpected = (method: string, value: Lua.LuaValue) =>
  Effect.die(new Error(`turtle.${method} returned ${Lua.show(value)}`));

const callWith =
  (native: Native) =>
  (method: string, ...args: ReadonlyArray<Lua.LuaValue>) =>
    native.call(method, args);

export const makeCtx = (native: Native): Effect.Effect<Ctx> =>
  Effect.map(Semaphore.make(1), (semaphore): Ctx => {
    const call = callWith(native);

    return {
      call,
      get: (decode, method, ...args) =>
        Effect.flatMap(call(method, ...args), ([first]) => {
          const decoded = decode(first);

          return decoded._tag === "Some" ? Effect.succeed(decoded.value) : unexpected(method, first);
        }),
      attempt: (method, ...args) => Effect.map(call(method, ...args), refusal),
      locked: (effect) =>
        Effect.flatMap(Effect.service(Holding), (held) =>
          held ? effect : Semaphore.withPermit(semaphore, Effect.provideService(effect, Holding, true)),
        ),
    };
  });

const SUFFIX = { front: "", up: "Up", down: "Down" } as const;

/** `dig`, `digUp` or `digDown`, and so on. */
export const towards = (base: string, direction: Direction) => `${base}${SUFFIX[direction]}`;

/** Lua arguments, leaving out the optional ones not given. */
export const optional = (...values: ReadonlyArray<Lua.LuaValue>): ReadonlyArray<Lua.LuaValue> => {
  let last = values.length - 1;

  while (last >= 0 && values[last] === undefined) {
    last--;
  }

  return values.slice(0, last + 1);
};
