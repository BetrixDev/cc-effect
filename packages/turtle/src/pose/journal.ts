import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { Native } from "../internal/native.ts";
import { refusal } from "../internal/reasons.ts";
import type { Move } from "../types.ts";
import { stepped, turned } from "./geometry.ts";
import type { Location } from "./types.ts";

/** What the pose file holds: the location, and a move that may or may not have happened. */
export interface Saved {
  readonly location: Location;
  readonly pending: Option.Option<Move>;
  readonly fuel: Option.Option<number>;
}

const decodeSaved = (value: Lua.LuaValue): Option.Option<Saved> => {
  const get = Lua.at(value);

  return Option.all({
    position: Lua.position(value),
    facing: get("facing", Lua.literal("north", "east", "south", "west")),
  }).pipe(
    Option.map((location) => ({
      location,
      pending: get("pending", Lua.literal("forward", "back", "up", "down")),
      fuel: get("fuel", Lua.number),
    })),
  );
};

const isTable = (value: unknown): value is Lua.LuaRecord => typeof value === "object" && value !== null;

/** The pose saved in `file`, if there is one that reads. */
export const readSaved = (file: string) =>
  Effect.sync(() => {
    if (!fs.exists(file)) {
      return Option.none<Saved>();
    }

    const [handle] = fs.open(file, "r");

    if (handle === undefined) {
      return Option.none<Saved>();
    }

    const text = handle.readAll();

    handle.close();

    const value: unknown = textutils.unserialise(text);

    return isTable(value) ? decodeSaved(value) : Option.none<Saved>();
  });

const writeSaved = (file: string, saved: Saved) =>
  Effect.sync(() => {
    const [handle] = fs.open(file, "w");

    handle?.write(
      textutils.serialise({
        ...saved.location.position,
        facing: saved.location.facing,
        pending: Option.getOrUndefined(saved.pending),
        fuel: Option.getOrUndefined(saved.fuel),
      }),
    );

    handle?.close();
  });

const isMove = (method: string): method is Move =>
  method === "forward" || method === "back" || method === "up" || method === "down";

const fuelLevel = (native: Native) =>
  Effect.map(native.call("getFuelLevel", []), ([level]) =>
    typeof level === "number" ? Option.some(level) : Option.none<number>(),
  );

/** The tracked location, and the `Native` wrapper that keeps it up to date. */
export interface Journal {
  readonly location: SubscriptionRef.SubscriptionRef<Location>;
  readonly set: (location: Location) => Effect.Effect<void>;
  readonly track: (native: Native) => Native;
}

export const makeJournal = (file: string | undefined, start: Location): Effect.Effect<Journal> => {
  const fuelOf = file === undefined ? () => Effect.succeedNone : fuelLevel;

  return Effect.map(SubscriptionRef.make(start), (location) => {
    const save = (pending: Option.Option<Move>, fuel: Option.Option<number>) =>
      file === undefined
        ? Effect.void
        : Effect.flatMap(SubscriptionRef.get(location), (current) =>
            writeSaved(file, { location: current, pending, fuel }),
          );

    const update = (change: (current: Location) => Location) =>
      Effect.andThen(SubscriptionRef.update(location, change), save(Option.none(), Option.none()));

    const moving = (native: Native, method: Move, args: ReadonlyArray<Lua.LuaValue>) =>
      Effect.gen(function* () {
        yield* save(Option.some(method), yield* fuelOf(native));

        const results = yield* native.call(method, args);

        yield* Option.isNone(refusal(results))
          ? update((current) => ({ ...current, position: stepped(current, method) }))
          : save(Option.none(), Option.none());

        return results;
      });

    const turning = (native: Native, method: string, args: ReadonlyArray<Lua.LuaValue>) =>
      Effect.tap(native.call(method, args), (results) =>
        Option.isNone(refusal(results))
          ? update((current) => ({
              ...current,
              facing: turned(current.facing, method === "turnLeft" ? -1 : 1),
            }))
          : Effect.void,
      );

    return {
      location,
      set: (next) => update(() => next),
      track: (native) => ({
        call: (method, args) => {
          if (isMove(method)) {
            return moving(native, method, args);
          }

          return method === "turnLeft" || method === "turnRight"
            ? turning(native, method, args)
            : native.call(method, args);
        },
      }),
    };
  });
};
