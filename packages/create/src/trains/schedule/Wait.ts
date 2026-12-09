import * as Duration from "effect/Duration";
import * as Option from "effect/Option";
import type { Comparison, Condition, DayInterval } from "./schedule.ts";

/**
 * What a train waits for at a stop: one condition, or several joined with `and` and `or`. Like `&&`
 * and `||`, `and` binds tighter: `a.and(b).or(c)` is "a and b, or c".
 */
export interface Wait {
  /** Create's form: the train moves on once all of any one group are met. */
  readonly groups: ReadonlyArray<ReadonlyArray<Condition>>;
  readonly and: (other: Wait) => Wait;
  readonly or: (other: Wait) => Wait;
}

const of = (groups: ReadonlyArray<ReadonlyArray<Condition>>): Wait => ({
  groups,
  and: (other) => {
    const last = groups.at(-1) ?? [];

    return of([...groups.slice(0, -1), ...other.groups.map((group) => [...last, ...group])]);
  },
  or: (other) => of([...groups, ...other.groups]),
});

const condition = (value: Condition): Wait => of([[value]]);

const timed = (_tag: "Delay" | "Idle", duration: Duration.Input): Wait => {
  const millis = Duration.toMillis(duration);

  if (millis % 60_000 === 0) {
    return condition({ _tag, value: millis / 60_000, unit: "minutes" });
  }

  return condition(
    millis % 1000 === 0
      ? { _tag, value: millis / 1000, unit: "seconds" }
      : { _tag, value: Math.round(millis / 50), unit: "ticks" },
  );
};

const slot = (item: string | false) => (item === false ? Option.none() : Option.some(item));

/** Builds the conditions a stop waits for. */
export const Wait = {
  /** Any `Condition`, such as an `Other` from another mod. */
  condition,
  /** A set time: `Wait.delay("90 seconds")`. Kept in the coarsest of minutes, seconds or ticks that is exact. */
  delay: (duration: Duration.Input) => timed("Delay", duration),
  seconds: (seconds: number) => condition({ _tag: "Delay", value: seconds, unit: "seconds" }),
  minutes: (minutes: number) => condition({ _tag: "Delay", value: minutes, unit: "minutes" }),
  /** No cargo has moved for this long. */
  idle: (duration: Duration.Input) => timed("Idle", duration),
  /** A time of day, `hour` 0 to 23, repeating `every` so many ticks (once a day by default). */
  timeOfDay: (hour: number, minute: number, every: DayInterval = 24_000) =>
    condition({ _tag: "TimeOfDay", hour, minute, every }),
  /** The train's cargo of `item` (any item if left out) compared with `threshold`. */
  items: (comparison: Comparison, threshold: number, measure: "items" | "stacks", item?: string) =>
    condition({
      _tag: "ItemThreshold",
      comparison,
      threshold,
      measure,
      item: Option.fromUndefinedOr(item),
    }),
  /** The train's fluid, in buckets, of the fluid in `bucket` (such as `minecraft:water_bucket`). */
  fluid: (comparison: Comparison, buckets: number, bucket?: string) =>
    condition({
      _tag: "FluidThreshold",
      comparison,
      threshold: buckets,
      bucket: Option.fromUndefinedOr(bucket),
    }),
  /** A redstone link on this frequency (two items, `false` for an empty slot) is powered, or not. */
  redstoneLink: (frequency: readonly [string | false, string | false], powered = true) =>
    condition({ _tag: "RedstoneLink", frequency: [slot(frequency[0]), slot(frequency[1])], powered }),
  /** At least `count` players aboard, or exactly `count`. */
  players: (count: number, exact = false) => condition({ _tag: "PlayerCount", count, exact }),
  /** The station has a redstone signal. */
  powered: condition({ _tag: "Powered" }),
  /** The station's chunk is unloaded. */
  unloaded: condition({ _tag: "Unloaded" }),
};
