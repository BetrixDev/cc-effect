import type { Gps } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { MoveError } from "../errors/failures.ts";
import { CannotCalibrate } from "../errors/pose.ts";
import type { TurtleApi } from "../Turtle.ts";
import { facingOf, turned } from "./geometry.ts";
import type { Journal } from "./journal.ts";
import type { Location } from "./types.ts";

const rounded = ({ x, y, z }: Gps.Position): Gps.Position => ({
  x: Math.round(x),
  y: Math.round(y),
  z: Math.round(z),
});

/**
 * Finds the location from GPS: where the turtle is, then a step forward (or back) and another fix
 * to learn which way it faces, then the step undone. Turns to find a free side if it must.
 */
export const calibration = (
  turtle: TurtleApi,
  journal: Journal,
  locate: Effect.Effect<Gps.Position, Gps.NoGpsFix>,
) => {
  const fix = Effect.map(locate, rounded);

  const tryMove = (move: "forward" | "back") =>
    turtle.move(move).pipe(
      Effect.as(true),
      Effect.catchTag("Obstructed", () => Effect.succeed(false)),
    );

  const learn = (start: Gps.Position, move: "forward" | "back") =>
    Effect.gen(function* () {
      const undo = turtle.move(move === "forward" ? "back" : "forward");
      const after = yield* Effect.onError(fix, () => Effect.ignore(undo));

      yield* undo;

      const went = facingOf(start, after);

      if (Option.isNone(went)) {
        return yield* new CannotCalibrate({ reason: "GPS positions before and after a step disagree" });
      }

      const location: Location = {
        position: start,
        facing: move === "forward" ? went.value : turned(went.value, 2),
      };

      yield* journal.set(location);

      return location;
    });

  const calibrate: Effect.Effect<Location, Gps.NoGpsFix | CannotCalibrate | MoveError> = turtle.exclusive(
    Effect.gen(function* () {
      const start = yield* fix;

      for (let turns = 0; turns < 4; turns++) {
        if (yield* tryMove("forward")) {
          return yield* learn(start, "forward");
        }

        if (yield* tryMove("back")) {
          return yield* learn(start, "back");
        }

        yield* turtle.turnRight;
      }

      return yield* new CannotCalibrate({ reason: "blocked on every side" });
    }),
  );

  return { calibrate };
};
