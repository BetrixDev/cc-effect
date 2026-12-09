import type { Instruction } from "./schedule.ts";
import type { ScheduleEntry } from "./TrainSchedule.ts";
import type { Wait } from "./Wait.ts";

/** A stop that waits: `until` sets what it waits for before the train moves on. */
export interface WaitingStop extends ScheduleEntry {
  readonly until: (wait: Wait) => ScheduleEntry;
}

const waiting = (instruction: Instruction): WaitingStop => ({
  instruction,
  until: (wait) => ({ instruction, conditions: wait.groups }),
});

/** Builds the entries of a schedule. */
export const Stop = {
  /** Go to a station; a glob, so `*` matches anything. */
  at: (station: string) => waiting({ _tag: "Destination", station }),
  /** Pick up packages addressed to `address`, a glob. */
  fetchPackages: (address: string) => waiting({ _tag: "FetchPackages", address }),
  /** Drop off the packages aboard at their addresses. */
  deliverPackages: waiting({ _tag: "DeliverPackages" }),
  /** Limit the train to a percent of its top speed, 5 to 100. */
  throttle: (percent: number): ScheduleEntry => ({ instruction: { _tag: "Throttle", percent } }),
  /** Rename the train. */
  rename: (title: string): ScheduleEntry => ({ instruction: { _tag: "Rename", title } }),
  /** Any `Instruction`, such as an `Other` from another mod. */
  instruction: waiting,
};
