import * as Effect from "effect/Effect";
import { changes, checkedLevel, coloursOf, maskOf } from "./internal/redstone.ts";
import type { RedstoneSides } from "./peripherals/RedstoneRelay.ts";

/** The computer's own redstone sides, through the `redstone` API. */
export const local: RedstoneSides<never> = {
  input: (side) => Effect.sync(() => redstone.getInput(side)),
  output: (side) => Effect.sync(() => redstone.getOutput(side)),
  setOutput: (side, on) => Effect.sync(() => redstone.setOutput(side, on)),
  analogInput: (side) => Effect.sync(() => redstone.getAnalogInput(side)),
  analogOutput: (side) => Effect.sync(() => redstone.getAnalogOutput(side)),
  setAnalogOutput: (side, level) =>
    Effect.flatMap(checkedLevel(level), (checked) =>
      Effect.sync(() => redstone.setAnalogOutput(side, checked)),
    ),
  bundledInput: (side) => Effect.sync(() => coloursOf(redstone.getBundledInput(side))),
  bundledOutput: (side) => Effect.sync(() => coloursOf(redstone.getBundledOutput(side))),
  setBundledOutput: (side, set) => Effect.sync(() => redstone.setBundledOutput(side, maskOf(set))),
  changes,
};
