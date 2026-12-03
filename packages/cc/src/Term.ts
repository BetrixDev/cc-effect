import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { printUnsafe } from "./internal/print.ts";
import * as Peripheral from "./Peripheral.ts";

/** A colour by name, as in the `colours` API. */
export type ColourName =
  | "white"
  | "orange"
  | "magenta"
  | "lightBlue"
  | "yellow"
  | "lime"
  | "pink"
  | "grey"
  | "lightGrey"
  | "cyan"
  | "purple"
  | "blue"
  | "brown"
  | "green"
  | "red"
  | "black";

/** Colours to apply while an effect runs; unset ones are left as they are. */
export interface Colours {
  readonly text?: ColourName | undefined;
  readonly background?: ColourName | undefined;
}

/**
 * A terminal: the computer's own screen, a window or a monitor. Programs (and the logger) write
 * through this service, so the same code can target any of them.
 */
export class Term extends Context.Service<
  Term,
  {
    readonly redirect: ITerminal;
    readonly write: (text: string) => Effect.Effect<void>;
    readonly print: (text: string) => Effect.Effect<void>;
    readonly clear: Effect.Effect<void>;
    readonly setCursorPos: (x: number, y: number) => Effect.Effect<void>;
    readonly size: Effect.Effect<{ readonly width: number; readonly height: number }>;
    readonly withColours: (
      colours: Colours,
    ) => <A, E, R>(self: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  }
>()("@cc-effect/cc/Term") {}

/** A Term over any CC terminal object: `term.current()`, a `window` or a monitor. */
export const make = (redirect: ITerminal) =>
  ({
    redirect,
    write: (text) => Effect.sync(() => redirect.write(text)),
    print: (text) => Effect.sync(() => printUnsafe(redirect, text)),
    clear: Effect.sync(() => {
      redirect.clear();

      redirect.setCursorPos(1, 1);
    }),
    setCursorPos: (x, y) => Effect.sync(() => redirect.setCursorPos(x, y)),
    size: Effect.sync(() => {
      const [width, height] = redirect.getSize();

      return { width, height };
    }),
    withColours: (wanted) => (self) =>
      Effect.acquireUseRelease(
        Effect.sync(() => {
          const previous = { text: redirect.getTextColour(), background: redirect.getBackgroundColour() };

          if (wanted.text !== undefined) {
            redirect.setTextColour(colours[wanted.text]);
          }

          if (wanted.background !== undefined) {
            redirect.setBackgroundColour(colours[wanted.background]);
          }

          return previous;
        }),
        () => self,
        (previous) =>
          Effect.sync(() => {
            redirect.setTextColour(previous.text);

            redirect.setBackgroundColour(previous.background);
          }),
      ),
  }) satisfies Term["Service"];

/** The computer's own screen, as `term.current()` is when the layer is built. */
export const layer: Layer.Layer<Term> = Layer.sync(Term, () => make(term.current()));

/** The first attached monitor, cleared, at the given text scale (default 1). */
export const layerMonitor = (options?: { readonly textScale?: number | undefined }) =>
  Layer.effect(
    Term,
    Effect.map(Peripheral.monitor, (monitor) => {
      monitor.setTextScale(options?.textScale ?? 1);

      monitor.clear();

      monitor.setCursorPos(1, 1);

      return make(monitor);
    }),
  );
