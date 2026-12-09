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

/** A schedule as read from a train: every entry's conditions, and Create's own table as `raw`. */
export interface ReadSchedule extends TrainSchedule {
  readonly entries: ReadonlyArray<
    ScheduleEntry & { readonly conditions: ReadonlyArray<ReadonlyArray<Condition>> }
  >;
  /** The entry the train is on, from 0, if Create saved it. */
  readonly progress: Option.Option<number>;
  readonly raw: Lua.LuaRecord;
}
