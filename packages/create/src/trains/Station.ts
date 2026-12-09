import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import { decodeSchedule, encodeSchedule } from "../internal/schedule.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { ReadSchedule, TrainSchedule } from "./schedule/TrainSchedule.ts";

/**
 * Whether a train can get to a station, and how far it is. `CannotReach`: a station matches, but
 * the tracks don't lead there. `NoTarget`: no station on the network matches.
 */
export type Reach =
  | { readonly _tag: "Reachable"; readonly distance: number }
  | { readonly _tag: "CannotReach" }
  | { readonly _tag: "NoTarget" };

/** A train on its way to, arriving at or leaving a station, by name. */
export type TrainMovement =
  | { readonly _tag: "Imminent"; readonly train: string }
  | { readonly _tag: "Arrival"; readonly train: string }
  | { readonly _tag: "Departure"; readonly train: string };

/**
 * A Train Station (`Create_Station`). Calls about the train work on the train stopped at it: with
 * none there they fail with `CreateError` "there is no train present", and with the station off any
 * track, "station is not connected to a track".
 */
export interface Station {
  readonly name: string;
  readonly stationName: Effect.Effect<string, CreateFailure>;
  readonly setStationName: (name: string) => Effect.Effect<void, CreateFailure>;
  readonly isInAssemblyMode: Effect.Effect<boolean, CreateFailure>;
  readonly setAssemblyMode: (assembling: boolean) => Effect.Effect<void, CreateFailure>;
  /** Assembles the train in front of it and leaves assembly mode. */
  readonly assemble: Effect.Effect<void, CreateFailure>;
  /** Takes the train stopped at it apart into blocks, entering assembly mode. */
  readonly disassemble: Effect.Effect<void, CreateFailure>;
  /** A train is stopped at the station. */
  readonly isTrainPresent: Effect.Effect<boolean, CreateFailure>;
  /** A train is about to arrive. */
  readonly isTrainImminent: Effect.Effect<boolean, CreateFailure>;
  /** A train is on its way here. */
  readonly isTrainEnroute: Effect.Effect<boolean, CreateFailure>;
  /** The name of the train stopped at it, `None` if there isn't one. */
  readonly trainName: Effect.Effect<Option.Option<string>, CreateFailure>;
  readonly setTrainName: (name: string) => Effect.Effect<void, CreateFailure>;
  /** The train's schedule, `None` if it has none. */
  readonly schedule: Effect.Effect<Option.Option<ReadSchedule>, CreateFailure>;
  /** Gives the train a schedule; it needs at least one entry. */
  readonly setSchedule: (schedule: TrainSchedule) => Effect.Effect<void, CreateFailure>;
  /** Whether the train can reach a station matching `station`, a glob (`*`), and how far it is. */
  readonly reach: (station: string) => Effect.Effect<Reach, CreateFailure>;
  readonly trains: Stream.Stream<TrainMovement>;
}

const reach = (device: CreateDevice) => (station: string) =>
  device.getAll(
    ([distance, reason]): Option.Option<Reach> => {
      if (typeof distance === "number") {
        return Option.some({ _tag: "Reachable", distance });
      }

      if (reason === "cannot-reach") {
        return Option.some({ _tag: "CannotReach" });
      }

      return reason === "no-target" ? Option.some({ _tag: "NoTarget" }) : Option.none();
    },
    "distanceTo",
    station,
  );

const noTrain = <A>(effect: Effect.Effect<A, CreateFailure>) =>
  effect.pipe(
    Effect.asSome,
    Effect.catchIf(
      (error) => error._tag === "CreateError" && error.reason === "there is no train present",
      () => Effect.succeedNone,
    ),
  );

const movements = (device: CreateDevice, event: string, tag: TrainMovement["_tag"]) =>
  device
    .events(event)
    .pipe(
      Stream.flatMap(([train]) =>
        Stream.fromIterable(typeof train === "string" ? [{ _tag: tag, train }] : []),
      ),
    );

const schedule = (device: CreateDevice) =>
  Effect.gen(function* () {
    const present = yield* noTrain(device.get(Lua.boolean, "hasSchedule"));

    if (Option.isNone(present) || !present.value) {
      return Option.none<ReadSchedule>();
    }

    return yield* Effect.asSome(device.get(decodeSchedule, "getSchedule"));
  });

export const Station = createKind("Create_Station", (device): Station => ({
  name: device.name,
  stationName: device.get(Lua.string, "getStationName"),
  setStationName: (name) => device.run("setStationName", name),
  isInAssemblyMode: device.get(Lua.boolean, "isInAssemblyMode"),
  setAssemblyMode: (assembling) => device.run("setAssemblyMode", assembling),
  assemble: device.run("assemble"),
  disassemble: device.run("disassemble"),
  isTrainPresent: device.get(Lua.boolean, "isTrainPresent"),
  isTrainImminent: device.get(Lua.boolean, "isTrainImminent"),
  isTrainEnroute: device.get(Lua.boolean, "isTrainEnroute"),
  trainName: noTrain(device.get(Lua.string, "getTrainName")),
  setTrainName: (name) => device.run("setTrainName", name),
  schedule: schedule(device),
  setSchedule: (value) =>
    value.entries.length === 0
      ? device.invalid("setSchedule", "a schedule needs at least one entry")
      : device.run("setSchedule", encodeSchedule(value)),
  reach: reach(device),
  trains: Stream.mergeAll(
    [
      movements(device, "train_imminent", "Imminent"),
      movements(device, "train_arrival", "Arrival"),
      movements(device, "train_departure", "Departure"),
    ],
    { concurrency: "unbounded" },
  ),
}));
