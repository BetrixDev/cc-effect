// The terminal as an Effect service. The same service drives the computer's own screen or a
// monitor, so programs (and the logger) don't care which one they write to.
import * as Context from "../effect/Context.ts"
import * as Effect from "../effect/Effect.ts"
import * as Layer from "../effect/Layer.ts"
import type { Monitor, Redirect } from "./globals.ts"
import * as Peripheral from "./Peripheral.ts"

export type Colour = keyof typeof colours

export interface Size {
  readonly width: number
  readonly height: number
}

export class Term extends Context.Service<Term, {
  /** The underlying CC terminal object, for code that needs the raw API. */
  readonly redirect: Redirect
  /** Writes at the cursor without wrapping or moving to a new line. */
  readonly write: (text: string) => Effect.Effect<void>
  /** Writes text, wrapping at the screen edge, then moves to the next line; scrolls at the bottom. */
  readonly print: (text: string) => Effect.Effect<void>
  readonly clear: Effect.Effect<void>
  readonly setCursorPos: (x: number, y: number) => Effect.Effect<void>
  readonly size: Effect.Effect<Size>
  /** Runs an effect with these colours, restoring the previous ones afterwards. */
  readonly withColours: (
    colours: { readonly text?: Colour; readonly background?: Colour },
  ) => <A, E, R>(self: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}>()("cc/Term") {}

const newLine = (redirect: Redirect): void => {
  const [, y] = redirect.getCursorPos()
  const [, height] = redirect.getSize()
  if (y >= height) {
    redirect.scroll(1)
    redirect.setCursorPos(1, height)
  } else {
    redirect.setCursorPos(1, y + 1)
  }
}

/** `print` without the Effect: wraps at the screen edge, then starts a new line. */
export const printUnsafe = (redirect: Redirect, text: string): void => {
  const [width] = redirect.getSize()
  for (const line of text.split("\n")) {
    let rest = line
    for (;;) {
      const [x] = redirect.getCursorPos()
      const room = Math.max(1, width - x + 1)
      redirect.write(rest.slice(0, room))
      rest = rest.slice(room)
      if (rest.length === 0) break
      newLine(redirect)
    }
    newLine(redirect)
  }
}

/** A Term over any CC terminal object: `term.current()`, a `window` or a monitor. */
export const make = (redirect: Redirect): Term["Service"] => ({
  redirect,
  write: (text) => Effect.sync(() => redirect.write(text)),
  print: (text) => Effect.sync(() => printUnsafe(redirect, text)),
  clear: Effect.sync(() => {
    redirect.clear()
    redirect.setCursorPos(1, 1)
  }),
  setCursorPos: (x, y) => Effect.sync(() => redirect.setCursorPos(x, y)),
  size: Effect.sync(() => {
    const [width, height] = redirect.getSize()
    return { width, height }
  }),
  withColours: (wanted) => (self) =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const previous = { text: redirect.getTextColour(), background: redirect.getBackgroundColour() }
        if (wanted.text !== undefined) redirect.setTextColour(colours[wanted.text])
        if (wanted.background !== undefined) redirect.setBackgroundColour(colours[wanted.background])
        return previous
      }),
      () => self,
      (previous) =>
        Effect.sync(() => {
          redirect.setTextColour(previous.text)
          redirect.setBackgroundColour(previous.background)
        }),
    ),
})

/** The computer's own screen (whatever `term.current()` is when the layer is built). */
export const layer: Layer.Layer<Term> = Layer.sync(Term, () => make(term.current()))

/** The first attached monitor, cleared, at the given text scale (default 1). */
export const layerMonitor = (options?: { readonly textScale?: number }): Layer.Layer<Term, Peripheral.PeripheralNotFound> =>
  Layer.effect(
    Term,
    Effect.gen(function*() {
      const monitor = yield* Peripheral.find<Monitor>("monitor")
      monitor.setTextScale(options?.textScale ?? 1)
      monitor.clear()
      monitor.setCursorPos(1, 1)
      return make(monitor)
    }),
  )
