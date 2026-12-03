// Exercises the CC platform layer: real timers, CC events as Streams, yielding under CPU load, and
// Ctrl+T (terminate) interrupting the program so finalizers run. Events: cc-events.events.lua.
import * as Effect from "./effect/Effect.ts"
import * as Schedule from "./effect/Schedule.ts"
import * as Stream from "./effect/Stream.ts"
import * as Cc from "./platform/Cc.ts"

const redstone = Cc.events("redstone").pipe(
  Stream.runForEach(() => Effect.log("redstone changed")),
)

const typed = Cc.events("char").pipe(
  Stream.map(([, char]) => String(char)),
  Stream.take(3),
  Stream.runCollect,
  Effect.map((chars) => chars.join("")),
)

const ticker = Effect.log("tick").pipe(Effect.repeat(Schedule.spaced("1 second")))

const busyWork = Effect.forEach(Array.from({ length: 100_000 }, (_, i) => i), (i) => Effect.succeed(i * 2), {
  discard: true,
})

const program = Effect.gen(function*() {
  yield* Effect.log("started")
  yield* Effect.forkChild(redstone)
  yield* Effect.forkChild(ticker)
  const word = yield* typed
  yield* Effect.log(`typed: ${word}`)
  yield* busyWork
  yield* Effect.log("busy work done; waiting for Ctrl+T")
  yield* Effect.never
}).pipe(Effect.ensuring(Effect.log("cleanup ran")))

Cc.runMain(program)
