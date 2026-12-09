import type { TrainSchedule as Schedule, WaitingStop } from "../src/index.ts";
import { Stop, TrainSchedule, Wait } from "../src/index.ts";

export const shuttle: Schedule = TrainSchedule.loop(
  Stop.at("Mine*").until(Wait.items(">", 26, "stacks").and(Wait.seconds(10)).or(Wait.minutes(2))),
  Stop.throttle(50),
  Stop.at("Central").until(Wait.idle("5 seconds")),
);

const refuel = [Stop.at("Depot").until(Wait.idle("10 seconds")), Stop.throttle(100)];

export const withShared = TrainSchedule.once(Stop.at("Mine"), refuel, Stop.deliverPackages);

export const throttleCannotWait: "until" extends keyof ReturnType<typeof Stop.throttle> ? false : true = true;

export const waitsOnce: "until" extends keyof ReturnType<WaitingStop["until"]> ? false : true = true;

// @ts-expect-error time of day repeats at one of Create's intervals
export const oddInterval = Wait.timeOfDay(8, 0, 5000);
