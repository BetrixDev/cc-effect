import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";
import type { Condition, Instruction } from "./schedule.ts";

/**
 * One stop of a schedule. The train moves on once any group of `conditions` is met, a group being
 * met when all of its conditions are. Only `Destination` and the package instructions wait; the
 * rest take no conditions.
 */
export interface ScheduleEntry {
  readonly instruction: Instruction;
  readonly conditions?: ReadonlyArray<ReadonlyArray<Condition>> | undefined;
}

/** A train's schedule. */
export interface TrainSchedule {
  readonly entries: ReadonlyArray<ScheduleEntry>;
  /** Start over after the last entry. */
  readonly cyclic: boolean;
}

type Stops = ReadonlyArray<ScheduleEntry | ReadonlyArray<ScheduleEntry>>;

const entries = (stops: Stops): ReadonlyArray<ScheduleEntry> =>
  stops
    .flatMap((stop) => ("instruction" in stop ? [stop] : stop))
    .map(({ instruction, conditions }) =>
      conditions === undefined ? { instruction } : { instruction, conditions },
    );

/**
 * Builds a schedule from `Stop`s, in order. A stop can also be an array of stops, to share a run of
 * them between schedules.
 */
export const TrainSchedule = {
  /** Starts over after the last stop. */
  loop: (...stops: Stops): TrainSchedule => ({ cyclic: true, entries: entries(stops) }),
  /** Stops after the last stop. */
  once: (...stops: Stops): TrainSchedule => ({ cyclic: false, entries: entries(stops) }),
};

/** A schedule as read from a train: every entry's conditions, and Create's own table as `raw`. */
export interface ReadSchedule extends TrainSchedule {
  readonly entries: ReadonlyArray<
    ScheduleEntry & { readonly conditions: ReadonlyArray<ReadonlyArray<Condition>> }
  >;
  /** The entry the train is on, from 0, if Create saved it. */
  readonly progress: Option.Option<number>;
  readonly raw: Lua.LuaRecord;
}
