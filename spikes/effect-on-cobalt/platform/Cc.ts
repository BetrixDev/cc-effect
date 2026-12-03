// CC: Tweaked platform layer for the real `effect` runtime: the entry point programs use.
// The event loop itself is Lua (lua/prelude.lua): setTimeout/setInterval/setImmediate on
// os.startTimer and os.queueEvent, and CC events through an EventTarget (see Events.ts).
import * as Cause from "../effect/Cause.ts"
import * as Effect from "../effect/Effect.ts"
import type * as Exit from "../effect/Exit.ts"
import * as Layer from "../effect/Layer.ts"
import * as Runtime from "../effect/Runtime.ts"
import * as Events from "./Events.ts"
import * as Logger from "./Logger.ts"
import * as Term from "./Term.ts"

export type { CcEvent } from "./Events.ts"
export const events = Events.events

declare const printError: (this: void, ...values: Array<unknown>) => void

const INTERRUPTED = 130

const run = Runtime.makeRunMain(({ fiber, teardown }) => {
  const onTerminate = () => fiber.interruptUnsafe()
  Events.target.addEventListener("terminate", onTerminate)
  fiber.addObserver((exit: Exit.Exit<unknown, unknown>) => {
    Events.target.removeEventListener("terminate", onTerminate)
    teardown(exit, (code) => {
      if (code === INTERRUPTED) printError("Terminated")
      else if (code !== 0) printError(`exit code ${code}`)
    })
  })
})

/** The services every program gets: the computer's screen as Term, and logs written to it. */
export const layer: Layer.Layer<Term.Term> = Layer.merge(Term.layer, Logger.layer.pipe(Layer.provide(Term.layer)))

/**
 * Runs the program's main Effect with `layer` provided. A CC `terminate` event (Ctrl+T)
 * interrupts it, so finalizers run first, then prints "Terminated" as CC does. A failure is logged
 * through the CC logger and its exit code printed.
 */
export const runMain = <A, E>(effect: Effect.Effect<A, E, Term.Term>): void =>
  run(
    effect.pipe(
      Effect.tapCause((cause) =>
        Cause.hasInterruptsOnly(cause) || !Runtime.getErrorReported(Cause.squash(cause))
          ? Effect.void
          : Effect.logError(cause)
      ),
      Effect.provide(layer),
    ),
    { disableErrorReporting: true },
  )
