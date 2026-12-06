import { Gps } from "@cc-effect/cc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { MoveError } from "./errors/failures.ts";
import type { CannotCalibrate } from "./errors/pose.ts";
import type { NotATurtle } from "./errors/tools.ts";
import { real } from "./internal/native.ts";
import type { Native } from "./internal/native.ts";
import { calibration } from "./pose/calibrate.ts";
import { stepped } from "./pose/geometry.ts";
import { makeJournal, readSaved } from "./pose/journal.ts";
import type { Saved } from "./pose/journal.ts";
import { navigation } from "./pose/navigate.ts";
import type { GoToError } from "./pose/navigate.ts";
import type { Facing, GoToOptions, Location, PoseOptions } from "./pose/types.ts";
import { make, Turtle } from "./Turtle.ts";
import type { TurtleApi } from "./Turtle.ts";

export type { GoToError };

/**
 * Where the turtle is and which way it faces, kept up to date as it moves: every move and turn the
 * `Turtle` service makes counts, from any fiber.
 */
export interface PoseApi {
  readonly location: Effect.Effect<Location>;
  /** The location now, then each time it changes. */
  readonly changes: Stream.Stream<Location>;
  /** Says where the turtle is (after it was moved by hand, or at a known landmark). */
  readonly set: (location: Location) => Effect.Effect<void>;
  readonly face: (facing: Facing) => Effect.Effect<void>;
  /**
   * Goes to `target` one axis at a time, taking whichever axis is free when one is blocked, and
   * clearing the way as `options` allow. `Blocked` when no step gets it closer.
   */
  readonly goTo: (target: Gps.Position, options?: GoToOptions) => Effect.Effect<void, GoToError>;
  /** Finds the location from GPS, taking a step and back to learn the facing. */
  readonly calibrate: Effect.Effect<Location, Gps.NoGpsFix | CannotCalibrate | MoveError>;
}

const ORIGIN: Location = { position: { x: 0, y: 0, z: 0 }, facing: "north" };

const restore = (native: Native, saved: Saved) =>
  Effect.gen(function* () {
    if (Option.isNone(saved.pending)) {
      return { location: saved.location, certain: true };
    }

    const [now] = yield* native.call("getFuelLevel", []);

    if (Option.isNone(saved.fuel) || typeof now !== "number") {
      return { location: saved.location, certain: false };
    }

    const moved = now === saved.fuel.value - 1;

    return {
      location: moved
        ? { ...saved.location, position: stepped(saved.location, saved.pending.value) }
        : saved.location,
      certain: true,
    };
  });

const build = (
  native: Native,
  options: PoseOptions,
  locate: Effect.Effect<Gps.Position, Gps.NoGpsFix>,
): Effect.Effect<
  { readonly turtle: TurtleApi; readonly pose: PoseApi },
  Gps.NoGpsFix | CannotCalibrate | MoveError
> =>
  Effect.gen(function* () {
    const saved = options.file === undefined ? Option.none<Saved>() : yield* readSaved(options.file);
    const restored = Option.isSome(saved) ? Option.some(yield* restore(native, saved.value)) : Option.none();

    const start = Option.match(restored, {
      onNone: () => options.start ?? ORIGIN,
      onSome: (found) => found.location,
    });

    const journal = yield* makeJournal(options.file, start);
    const turtle = yield* make(journal.track(native));

    const pose: PoseApi = {
      ...navigation(turtle, journal),
      ...calibration(turtle, journal, locate),
      location: SubscriptionRef.get(journal.location),
      changes: SubscriptionRef.changes(journal.location),
      set: journal.set,
    };

    const uncertain = Option.exists(restored, (found) => !found.certain);
    const unknown = Option.isNone(restored) && options.start === undefined;

    if (options.gps === true && (uncertain || unknown)) {
      yield* pose.calibrate;
    } else {
      if (uncertain) {
        yield* Effect.logWarning("a move was cut off and fuel is unlimited: assuming it didn't happen");
      }

      yield* journal.set(start);
    }

    return { turtle, pose };
  });

/** What building the `Pose` layer can fail with. */
export type PoseLayerError = Gps.NoGpsFix | CannotCalibrate | MoveError;

/**
 * The turtle's location as a service. Its layers provide `Turtle` too: moves go through that
 * `Turtle` for the location to follow them.
 */
export class Pose extends Context.Service<Pose, PoseApi>()("@cc-effect/turtle/Pose") {
  /** The turtle this program runs on, with its location found as `options` say. */
  static readonly layer = (options?: PoseOptions): Layer.Layer<Pose | Turtle, NotATurtle | PoseLayerError> =>
    Layer.effectContext(
      Effect.flatMap(real, (native) =>
        Effect.map(build(native, options ?? {}, Gps.locate()), ({ turtle, pose }) =>
          Context.make(Turtle, turtle).pipe(Context.add(Pose, pose)),
        ),
      ),
    );

  /** Any other `Native`, such as a `TurtleSim`'s, with `locate` standing in for GPS. */
  static readonly layerNative = (
    native: Native,
    options?: PoseOptions & { readonly locate?: Effect.Effect<Gps.Position, Gps.NoGpsFix> | undefined },
  ): Layer.Layer<Pose | Turtle, PoseLayerError> =>
    Layer.effectContext(
      Effect.map(build(native, options ?? {}, options?.locate ?? Gps.locate()), ({ turtle, pose }) =>
        Context.make(Turtle, turtle).pipe(Context.add(Pose, pose)),
      ),
    );
}
