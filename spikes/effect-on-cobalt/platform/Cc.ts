// CC: Tweaked platform layer for the real `effect` runtime.
// The event loop itself is Lua (lua/prelude.lua): it provides setTimeout/setInterval/setImmediate on
// os.startTimer and os.queueEvent, and `__cc`, an EventTarget over CC events.
import type * as Exit from "../effect/Exit.ts"
import * as Runtime from "../effect/Runtime.ts"
import * as Stream from "../effect/Stream.ts"

/** A CC event as `os.pullEvent` returns it: the name, then its parameters. */
export type CcEvent = readonly [name: string, ...params: Array<unknown>]

interface CcEventTarget {
  addEventListener(name: string, listener: (event: CcEvent) => void): void
  removeEventListener(name: string, listener: (event: CcEvent) => void): void
}

declare const __cc: CcEventTarget
declare const printError: (this: void, ...values: Array<unknown>) => void

/** Every CC event with this name (`"redstone"`, `"char"`, `"modem_message"`, ...), as a Stream. */
export const events = (name: string): Stream.Stream<CcEvent> => Stream.fromEventListener<CcEvent>(__cc, name)

const INTERRUPTED = 130

/**
 * Runs the program's main Effect. A CC `terminate` event (Ctrl+T) interrupts it, so finalizers
 * run first, then prints "Terminated" as CC does. Failures are logged and their exit code printed.
 */
export const runMain = Runtime.makeRunMain(({ fiber, teardown }) => {
  const onTerminate = () => fiber.interruptUnsafe()
  __cc.addEventListener("terminate", onTerminate)
  fiber.addObserver((exit: Exit.Exit<unknown, unknown>) => {
    __cc.removeEventListener("terminate", onTerminate)
    teardown(exit, (code) => {
      if (code === INTERRUPTED) printError("Terminated")
      else if (code !== 0) printError(`exit code ${code}`)
    })
  })
})
