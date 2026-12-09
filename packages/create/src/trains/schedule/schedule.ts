import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";

/** The unit of a wait. */
export type TimeUnit = "ticks" | "seconds" | "minutes";

/** How a cargo threshold compares. */
export type Comparison = ">" | "<" | "=";

/**
 * What a schedule entry tells the train to do. Station names and package addresses are globs (`*`
 * matches anything). `Throttle` is a percent of top speed, 5 to 100. Instructions from other mods
 * are `Other`, kept as Create gives them.
 */
export type Instruction =
  | { readonly _tag: "Destination"; readonly station: string }
  | { readonly _tag: "Rename"; readonly title: string }
  | { readonly _tag: "Throttle"; readonly percent: number }
  | { readonly _tag: "DeliverPackages" }
  | { readonly _tag: "FetchPackages"; readonly address: string }
  | { readonly _tag: "Other"; readonly id: string; readonly data: Lua.LuaRecord };

/** How often a time-of-day condition comes round, in ticks: 24000 is once a day. */
export type DayInterval = 24_000 | 12_000 | 6000 | 4000 | 3000 | 2000 | 1000 | 750 | 500 | 250;

/**
 * What a train waits for at a stop.
 *
 * - `Delay`: a set time; `Idle`: no cargo has moved for that long.
 * - `TimeOfDay`: `hour` 0 to 23 and `minute` 0 to 59, repeating `every` so many ticks.
 * - `ItemThreshold`, `FluidThreshold`: the train's cargo compared with `threshold` (fluids in
 *   buckets, given by a bucket item such as `minecraft:water_bucket`). `None` is any item.
 * - `RedstoneLink`: a link on the frequency (two items, `None` for an empty slot) is `powered`, or
 *   not.
 * - `PlayerCount`: so many players aboard, `exact`ly or at least.
 * - `Powered`: the station has a redstone signal; `Unloaded`: its chunk is unloaded.
 * - `Other`: a condition from another mod, kept as Create gives it.
 */
export type Condition =
  | { readonly _tag: "Delay"; readonly value: number; readonly unit: TimeUnit }
  | { readonly _tag: "Idle"; readonly value: number; readonly unit: TimeUnit }
  | {
      readonly _tag: "TimeOfDay";
      readonly hour: number;
      readonly minute: number;
      readonly every: DayInterval;
    }
  | {
      readonly _tag: "ItemThreshold";
      readonly item: Option.Option<string>;
      readonly comparison: Comparison;
      readonly threshold: number;
      readonly measure: "items" | "stacks";
    }
  | {
      readonly _tag: "FluidThreshold";
      readonly bucket: Option.Option<string>;
      readonly comparison: Comparison;
      readonly threshold: number;
    }
  | {
      readonly _tag: "RedstoneLink";
      readonly frequency: readonly [Option.Option<string>, Option.Option<string>];
      readonly powered: boolean;
    }
  | { readonly _tag: "PlayerCount"; readonly count: number; readonly exact: boolean }
  | { readonly _tag: "Powered" }
  | { readonly _tag: "Unloaded" }
  | { readonly _tag: "Other"; readonly id: string; readonly data: Lua.LuaRecord };
