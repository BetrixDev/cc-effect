import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import {
  SequencedGearshift,
  Signal,
  SpeedController,
  Speedometer,
  Station,
  Stressometer,
} from "../src/index.ts";
import { Stop, TrainSchedule, Wait } from "../src/index.ts";
import type { Condition } from "../src/index.ts";
import { done, some, trace } from "./trace.ts";

const showCondition = (condition: Condition) => {
  switch (condition._tag) {
    case "Delay":
    case "Idle":
      return `${condition._tag}(${condition.value} ${condition.unit})`;
    case "TimeOfDay":
      return `TimeOfDay(${condition.hour}:${condition.minute}/${condition.every})`;
    case "ItemThreshold":
      return `ItemThreshold(${some(condition.item, (item) => item)} ${condition.comparison} ${condition.threshold} ${condition.measure})`;
    case "RedstoneLink":
      return `RedstoneLink(${condition.frequency.map((slot) => some(slot, (item) => item)).join("+")} ${condition.powered})`;
    case "PlayerCount":
      return `PlayerCount(${condition.count} ${condition.exact})`;
    default:
      return condition._tag;
  }
};

const schedule = TrainSchedule.loop(
  Stop.at("Central*").until(
    Wait.seconds(10)
      .and(Wait.items(">", 64, "stacks", "minecraft:iron_ingot"))
      .or(Wait.timeOfDay(8, 30, 12_000)),
  ),
  Stop.throttle(50),
  Stop.at("Mine").until(
    Wait.redstoneLink(["minecraft:redstone", false], false).and(Wait.players(1, true)).and(Wait.powered),
  ),
);

const showWait = (wait: Wait) => wait.groups.map((group) => group.map(showCondition).join("&")).join("|");

const kinetics = Effect.gen(function* () {
  const speedometer = yield* Peripheral.find(Speedometer);
  const stressometer = yield* Peripheral.find(Stressometer);
  const controller = yield* Peripheral.find(SpeedController);
  const gearshift = yield* Peripheral.find(SequencedGearshift);

  yield* trace("speed", speedometer.speed, String);

  yield* trace(
    "stress",
    Effect.all([stressometer.stress, stressometer.capacity]),
    ([stress, capacity]) => `${stress}/${capacity}`,
  );

  yield* trace("setTargetSpeed(-64)", controller.setTargetSpeed(-64), done);

  yield* trace("targetSpeed", controller.targetSpeed, String);

  yield* trace("setTargetSpeed(300)", controller.setTargetSpeed(300), done);

  yield* trace("rotate(-90, fast)", gearshift.rotate(-90, { fast: true }), done);

  yield* trace("isRunning after rotate", gearshift.isRunning, String);

  yield* trace("move(3, no wait)", gearshift.move(3, { wait: false }), done);

  yield* trace("isRunning after move", gearshift.isRunning, String);
});

const trains = Effect.gen(function* () {
  const station = yield* Peripheral.find(Station);
  const signal = yield* Peripheral.find(Signal);

  yield* trace("stationName", station.stationName, String);

  yield* trace("trainName", station.trainName, (name) => some(name, String));

  yield* trace(
    "wait",
    Effect.succeed([
      Wait.delay("90 seconds"),
      Wait.idle("2 minutes"),
      Wait.delay("1500 millis"),
      Wait.powered.and(Wait.unloaded.or(Wait.players(2))),
      Wait.powered.or(Wait.unloaded).and(Wait.players(2)),
    ]),
    (waits) => waits.map(showWait).join(" ; "),
  );

  yield* trace("schedule before", station.schedule, (value) => some(value, () => "some"));

  yield* trace("setSchedule", station.setSchedule(schedule), done);

  yield* trace("schedule", station.schedule, (value) =>
    some(
      value,
      (read) =>
        `cyclic=${read.cyclic} ` +
        read.entries
          .map(
            ({ instruction, conditions }) =>
              `${instruction._tag}${instruction._tag === "Destination" ? `(${instruction.station})` : ""}` +
              `[${conditions.map((group) => group.map(showCondition).join("&")).join("|")}]`,
          )
          .join(" "),
    ),
  );

  yield* trace("setSchedule(empty)", station.setSchedule({ cyclic: false, entries: [] }), done);

  yield* trace("reach(Central*)", station.reach("Central*"), (reach) =>
    reach._tag === "Reachable" ? `${reach._tag} ${reach.distance}` : reach._tag,
  );

  yield* trace("reach(Island)", station.reach("Island"), (reach) => reach._tag);

  yield* trace("reach(Nowhere)", station.reach("Nowhere"), (reach) => reach._tag);

  yield* trace(
    "signal",
    Effect.all([signal.state, signal.type, signal.blockingTrains]),
    ([state, type, names]) => `${state} ${type} ${names.join(",")}`,
  );

  yield* trace("setForcedRed", Effect.andThen(signal.setForcedRed(true), signal.isForcedRed), String);

  yield* trace("disassemble", station.disassemble, done);

  yield* trace("trainName gone", station.trainName, (name) => some(name, String));

  yield* trace("schedule gone", station.schedule, (value) => some(value, () => "some"));

  yield* trace("setTrainName gone", station.setTrainName("Ghost"), done);
});

const program = Effect.gen(function* () {
  const speedometer = yield* Peripheral.find(Speedometer);
  const stressometer = yield* Peripheral.find(Stressometer);
  const station = yield* Peripheral.find(Station);
  const signal = yield* Peripheral.find(Signal);

  const speeds = yield* Effect.forkChild(Stream.runCollect(Stream.take(speedometer.changes, 1)));
  const stresses = yield* Effect.forkChild(Stream.runCollect(Stream.take(stressometer.changes, 2)));
  const movements = yield* Effect.forkChild(Stream.runCollect(Stream.take(station.trains, 1)));
  const signals = yield* Effect.forkChild(Stream.runCollect(Stream.take(signal.changes, 1)));

  yield* Effect.yieldNow;

  print("create ready");

  yield* kinetics;

  yield* trains;

  yield* trace("speed changes", Fiber.join(speeds), (values) => values.join(","));

  yield* trace("stress changes", Fiber.join(stresses), (values) =>
    values
      .map((reading) => (reading._tag === "Stress" ? `${reading.stress}/${reading.capacity}` : reading._tag))
      .join(","),
  );

  yield* trace("train movements", Fiber.join(movements), (values) =>
    values.map((movement) => `${movement._tag} ${movement.train}`).join(","),
  );

  yield* trace("signal changes", Fiber.join(signals), (values) => values.join(","));

  print("create done");
});

CcRuntime.runMain(program);
