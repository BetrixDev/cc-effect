import { Lua } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** A train passing over a Train Observer, by name: `passing` while it does, then `passed`. */
export interface TrainPass {
  readonly train: string;
  readonly passing: boolean;
}

/** A Train Observer (`Create_TrainObserver`). */
export interface TrainObserver {
  readonly name: string;
  readonly isTrainPassing: Effect.Effect<boolean, CreateFailure>;
  /** `None` when no train is passing. */
  readonly passingTrain: Effect.Effect<Option.Option<string>, CreateFailure>;
  readonly passes: Stream.Stream<TrainPass>;
}

const passes = (passing: boolean) => (params: ReadonlyArray<Lua.LuaValue>) => {
  const [train] = params;

  return Stream.fromIterable(typeof train === "string" ? [{ train, passing }] : []);
};

export const TrainObserver = createKind("Create_TrainObserver", (device): TrainObserver => ({
  name: device.name,
  isTrainPassing: device.get(Lua.boolean, "isTrainPassing"),
  passingTrain: device.get(Lua.optional(Lua.string), "getPassingTrainName"),
  passes: Stream.merge(
    device.events("train_passing").pipe(Stream.flatMap(passes(true))),
    device.events("train_passed").pipe(Stream.flatMap(passes(false))),
  ),
}));
