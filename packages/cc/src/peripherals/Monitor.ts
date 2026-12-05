import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { terminalOf } from "../internal/api.ts";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import { find, wrap } from "../peripheral/lookup.ts";
import { Term as TermService, make } from "../term/terminal.ts";
import type { Term } from "../term/terminal.ts";

/** A monitor's text scale: 0.5 to 5, in steps of 0.5. */
export type TextScale = 0.5 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | 4.5 | 5;

/** A monitor (`monitor`): a `Term` to draw on, its text scale, and touches on it. */
export interface Monitor {
  readonly name: string;
  readonly term: Term["Service"];
  readonly setTextScale: (scale: TextScale) => Effect.Effect<void, PeripheralFailure>;
  readonly textScale: Effect.Effect<number, PeripheralFailure>;
  /** Touches (right-clicks) on this monitor, in character cells from 1, 1. */
  readonly touches: Stream.Stream<{ readonly x: number; readonly y: number }>;
  /** This monitor's new size in characters, each time it changes (text scale, or the monitor grew). */
  readonly resizes: Stream.Stream<{ readonly width: number; readonly height: number }>;
}

export const Monitor = kind(
  "monitor",
  (device): Monitor => {
    const terminal = terminalOf(device.name) ?? term.current();

    return {
      name: device.name,
      term: make(terminal),
      setTextScale: (scale) => device.run("setTextScale", scale),
      textScale: device.get(Decode.number, "getTextScale"),
      touches: device.events("monitor_touch").pipe(Stream.map(([x, y]) => ({ x: Number(x), y: Number(y) }))),
      resizes: device.events("monitor_resize").pipe(
        Stream.map(() => {
          const [width, height] = terminal.getSize();

          return { width, height };
        }),
      ),
    };
  },
  { accepts: (device) => Effect.sync(() => terminalOf(device.name) !== undefined) },
);

/**
 * A monitor as the `Term`: the one under `name`, or the first attached. Cleared, at the given text
 * scale (default 1). `Effect.provide(board, monitorTerm())` draws `board` on a monitor.
 */
export const monitorTerm = (options?: {
  readonly name?: string | undefined;
  readonly textScale?: TextScale | undefined;
}) =>
  Layer.effect(
    TermService,
    Effect.gen(function* () {
      const monitor = yield* options?.name === undefined ? find(Monitor) : wrap(Monitor, options.name);

      yield* monitor.setTextScale(options?.textScale ?? 1);

      yield* monitor.term.clear;

      return monitor.term;
    }),
  );
