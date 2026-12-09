import { Lua } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** What a signal shows. `INVALID` is a signal Create can't make sense of, e.g. on a junction. */
export type SignalState = "RED" | "YELLOW" | "GREEN" | "INVALID";

/** An entry signal guards the block behind it; a cross signal only lets trains through that can leave it. */
export type SignalType = "ENTRY_SIGNAL" | "CROSS_SIGNAL";

/**
 * A Train Signal (`Create_Signal`). Calls about its track section fail with `CreateError` "no signal"
 * when it isn't placed against a track.
 */
export interface Signal {
  readonly name: string;
  readonly state: Effect.Effect<SignalState, CreateFailure>;
  /** Held at red, as a redstone signal would. */
  readonly isForcedRed: Effect.Effect<boolean, CreateFailure>;
  readonly setForcedRed: (forced: boolean) => Effect.Effect<void, CreateFailure>;
  readonly type: Effect.Effect<SignalType, CreateFailure>;
  /** Switches between entry and cross signal. */
  readonly cycleType: Effect.Effect<void, CreateFailure>;
  /** The trains in the section it guards. */
  readonly blockingTrains: Effect.Effect<ReadonlyArray<string>, CreateFailure>;
  readonly changes: Stream.Stream<SignalState>;
}

const signalState = Lua.literal("RED", "YELLOW", "GREEN", "INVALID");

export const Signal = createKind("Create_Signal", (device): Signal => ({
  name: device.name,
  state: device.get(signalState, "getState"),
  isForcedRed: device.get(Lua.boolean, "isForcedRed"),
  setForcedRed: (forced) => device.run("setForcedRed", forced),
  type: device.get(Lua.literal("ENTRY_SIGNAL", "CROSS_SIGNAL"), "getSignalType"),
  cycleType: device.run("cycleSignalType"),
  blockingTrains: device.get(Lua.array(Lua.string), "listBlockingTrainNames"),
  changes: device
    .events("train_signal_state_change")
    .pipe(Stream.flatMap(([state]) => Stream.fromIterable(Option.toArray(signalState(state))))),
}));
