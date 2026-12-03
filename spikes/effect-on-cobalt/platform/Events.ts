// CC events as Streams. The event loop (lua/prelude.lua) exposes them as `__cc`, an EventTarget.
import * as Stream from "../effect/Stream.ts"

/** A CC event as `os.pullEvent` returns it: the name, then its parameters. */
export type CcEvent = readonly [name: string, ...params: Array<unknown>]

export interface CcEventTarget {
  addEventListener(name: string, listener: (event: CcEvent) => void): void
  removeEventListener(name: string, listener: (event: CcEvent) => void): void
}

declare const __cc: CcEventTarget

/** The loop's event target, for code that registers listeners itself. */
export const target: CcEventTarget = __cc

/** Every CC event with this name (`"redstone"`, `"char"`, `"modem_message"`, ...), as a Stream. */
export const events = (name: string): Stream.Stream<CcEvent> => Stream.fromEventListener<CcEvent>(__cc, name)
