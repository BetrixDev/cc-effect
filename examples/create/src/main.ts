import { CcRuntime, Peripheral } from "@cc-effect/cc";
import { DisplayLink, SpeedController, Station, Stressometer } from "@cc-effect/create";
import type { TrainMovement, TrainSchedule } from "@cc-effect/create";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

class Platform extends Peripheral.Service<Platform>()("Platform", Station) {}

class Board extends Peripheral.Service<Board>()("Board", DisplayLink) {}

class Stress extends Peripheral.Service<Stress>()("Stress", Stressometer) {}

class Throttle extends Peripheral.Service<Throttle>()("Throttle", SpeedController) {}

const shuttle: TrainSchedule = {
  cyclic: true,
  entries: [
    {
      instruction: { _tag: "Destination", station: "Mine*" },
      conditions: [
        [{ _tag: "ItemThreshold", item: Option.none(), comparison: ">", threshold: 26, measure: "stacks" }],
      ],
    },
    {
      instruction: { _tag: "Destination", station: "Central" },
      conditions: [[{ _tag: "Idle", value: 5, unit: "seconds" }]],
    },
  ],
};

const status = (movement: TrainMovement) => {
  switch (movement._tag) {
    case "Imminent":
      return "arriving";
    case "Arrival":
      return "at platform";
    case "Departure":
      return "departed";
  }
};

const announce = (movement: TrainMovement) =>
  Effect.gen(function* () {
    const platform = yield* Platform;
    const board = yield* Board;
    const name = yield* platform.stationName;

    yield* board.show([name, `${movement.train}: ${status(movement)}`]);
  });

const dispatch = Effect.gen(function* () {
  const platform = yield* Platform;

  yield* platform.trains.pipe(
    Stream.filter((movement) => movement._tag === "Arrival"),
    Stream.runForEach((movement) =>
      Effect.gen(function* () {
        const schedule = yield* platform.schedule;

        if (Option.isNone(schedule)) {
          yield* platform.setSchedule(shuttle);

          yield* Effect.log(`gave ${movement.train} the shuttle schedule`);
        }
      }),
    ),
  );
});

const easeOff = Effect.gen(function* () {
  const stress = yield* Stress;
  const throttle = yield* Throttle;

  yield* stress.changes.pipe(
    Stream.filter((reading) => reading._tag === "Overstressed"),
    Stream.runForEach(() =>
      Effect.gen(function* () {
        const speed = yield* throttle.targetSpeed;

        yield* throttle.setTargetSpeed(Math.trunc(speed / 2));

        yield* Effect.log(`overstressed: speed ${speed} -> ${Math.trunc(speed / 2)}`);
      }),
    ),
  );
});

const program = Effect.gen(function* () {
  const platform = yield* Platform;

  yield* Effect.all([platform.trains.pipe(Stream.runForEach(announce)), dispatch, easeOff], {
    concurrency: "unbounded",
  });
});

CcRuntime.runMain(program, {
  layer: Layer.mergeAll(Platform.layer(), Board.layer(), Stress.layer(), Throttle.layer()),
});
