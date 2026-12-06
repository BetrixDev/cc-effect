import type { Gps } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { DigError, MoveError } from "../errors/failures.ts";
import { NotEnoughFuel } from "../errors/items.ts";
import { Blocked } from "../errors/pose.ts";
import type { TurtleApi } from "../Turtle.ts";
import type { Direction } from "../types.ts";
import { facingAlong, turnsBetween } from "./geometry.ts";
import type { Journal } from "./journal.ts";
import type { Axis, Facing, GoToOptions } from "./types.ts";

/** What `goTo` can fail with. */
export type GoToError = MoveError | DigError | Blocked | NotEnoughFuel;

const distance = (from: Gps.Position, to: Gps.Position) =>
  Math.abs(to.x - from.x) + Math.abs(to.y - from.y) + Math.abs(to.z - from.z);

const AXES: ReadonlyArray<Axis> = ["x", "y", "z"];

const defaultOrder = (from: Gps.Position, to: Gps.Position): ReadonlyArray<Axis> =>
  to.y > from.y ? ["y", "x", "z"] : ["x", "z", "y"];

export const navigation = (turtle: TurtleApi, journal: Journal) => {
  const here = SubscriptionRef.get(journal.location);

  const face = (facing: Facing) =>
    turtle.exclusive(
      Effect.gen(function* () {
        const turns = turnsBetween((yield* here).facing, facing);

        if (turns === 1) {
          yield* turtle.turnRight;
        } else if (turns === 2) {
          yield* turtle.turnAround;
        } else if (turns === 3) {
          yield* turtle.turnLeft;
        }
      }),
    );

  const clear = (direction: Direction, options: GoToOptions | undefined) =>
    Effect.gen(function* () {
      if (options?.dig === true) {
        const dug = yield* turtle
          .dig(direction)
          .pipe(Effect.catchTag("Unbreakable", () => Effect.succeed(false)));

        if (dug) {
          return true;
        }
      }

      return options?.attack === false
        ? false
        : yield* turtle.attack(direction).pipe(Effect.catchTag("NoTool", () => Effect.succeed(false)));
    });

  const advance = (move: "forward" | "up" | "down", options: GoToOptions | undefined) =>
    Effect.gen(function* () {
      const direction: Direction = move === "forward" ? "front" : move;

      for (let attempt = 0; attempt <= (options?.retries ?? 10); attempt++) {
        const moved = yield* turtle.move(move).pipe(
          Effect.as(true),
          Effect.catchTag("Obstructed", () => Effect.succeed(false)),
        );

        if (moved || !(yield* clear(direction, options))) {
          return moved;
        }
      }

      return false;
    });

  const along = (axis: Axis, sign: number, options: GoToOptions | undefined) => {
    if (axis === "y") {
      return advance(sign > 0 ? "up" : "down", options);
    }

    return Effect.andThen(face(facingAlong(axis, sign)), advance("forward", options));
  };

  const fuelFor = (steps: number, burn: GoToOptions["refuel"]) =>
    Effect.gen(function* () {
      const level = yield* turtle.fuel;

      if (level >= steps) {
        return;
      }

      if (burn === undefined) {
        return yield* new NotEnoughFuel({ level, wanted: steps });
      }

      yield* turtle.refuel({ until: steps, item: burn }).pipe(
        Effect.catchTags({
          ItemNotFound: () => Effect.fail(new NotEnoughFuel({ level, wanted: steps })),
          NotFuel: () => Effect.fail(new NotEnoughFuel({ level, wanted: steps })),
        }),
      );
    });

  const goTo = (target: Gps.Position, options?: GoToOptions): Effect.Effect<void, GoToError> =>
    turtle.exclusive(
      Effect.gen(function* () {
        const start = (yield* here).position;
        const order = options?.order ?? defaultOrder(start, target);

        yield* fuelFor(distance(start, target), options?.refuel);

        for (;;) {
          const { position } = yield* here;
          const left = { x: target.x - position.x, y: target.y - position.y, z: target.z - position.z };

          const axes = [...order, ...AXES.filter((axis) => !order.includes(axis))].filter(
            (axis) => left[axis] !== 0,
          );

          if (axes.length === 0) {
            return;
          }

          let progressed = false;

          for (const axis of axes) {
            if (!progressed && (yield* along(axis, Math.sign(left[axis]), options))) {
              progressed = true;
            }
          }

          if (!progressed) {
            return yield* new Blocked({ position, target });
          }
        }
      }),
    );

  return { face, goTo };
};
