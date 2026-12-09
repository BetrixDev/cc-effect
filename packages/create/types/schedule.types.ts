import * as Option from "effect/Option";
import type { Condition, TrainSchedule } from "../src/index.ts";

export const schedule: TrainSchedule = {
  cyclic: true,
  entries: [
    {
      instruction: { _tag: "Destination", station: "Mine*" },
      conditions: [[{ _tag: "Delay", value: 5, unit: "seconds" }]],
    },
    { instruction: { _tag: "Throttle", percent: 50 } },
  ],
};

// @ts-expect-error a delay needs its unit
export const noUnit: Condition = { _tag: "Delay", value: 5 };

// @ts-expect-error time of day repeats at one of Create's intervals
export const oddInterval: Condition = { _tag: "TimeOfDay", hour: 8, minute: 0, every: 5000 };

export const link: Condition = {
  _tag: "RedstoneLink",
  frequency: [Option.some("minecraft:redstone"), Option.none()],
  powered: true,
};
