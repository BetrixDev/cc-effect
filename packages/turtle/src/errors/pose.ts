import type { Gps } from "@cc-effect/cc";
import * as Data from "effect/Data";

/** `goTo` couldn't get any closer from `position`: every way towards `target` is blocked. */
export class Blocked extends Data.TaggedError("Blocked")<{
  readonly position: Gps.Position;
  readonly target: Gps.Position;
}> {}

/** The turtle couldn't take a step in any direction to learn which way it faces, or GPS disagreed. */
export class CannotCalibrate extends Data.TaggedError("CannotCalibrate")<{ readonly reason: string }> {}
