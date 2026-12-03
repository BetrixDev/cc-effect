// Exercises the Term, Peripheral and Logger services: logs go to the computer's screen (Cc.runMain
// provides that), a status board goes to the monitor, and a missing peripheral is a typed error.
import * as Effect from "./effect/Effect.ts"
import * as Cc from "./platform/Cc.ts"
import * as Peripheral from "./platform/Peripheral.ts"
import * as Term from "./platform/Term.ts"

// The status board takes whichever Term it is given; here, the monitor.
const board = Effect.gen(function*() {
  const screen = yield* Term.Term
  const { width, height } = yield* screen.size
  yield* screen.print(`Reactor status (${width}x${height})`).pipe(screen.withColours({ text: "yellow" }))
  for (const [name, ok] of [["coolant", true], ["fuel", true], ["shielding", false]] as const) {
    yield* screen.write(`${name}: `)
    yield* screen.print(ok ? "ok" : "LOW").pipe(screen.withColours({ text: ok ? "lime" : "red" }))
  }
  yield* screen.print("A long line that is wider than the monitor wraps onto the next line by itself.")
})

const program = Effect.gen(function*() {
  yield* Effect.log("starting")
  yield* board.pipe(Effect.provide(Term.layerMonitor()))
  yield* Effect.logInfo("board drawn on the monitor")

  const printer = yield* Peripheral.find("printer").pipe(
    Effect.catchTag("PeripheralNotFound", (e) => Effect.as(Effect.logWarning(`no ${e.type} attached`), undefined)),
  )
  yield* Effect.logDebug("printer:", printer ?? "none")
  yield* Effect.logError("something went wrong", { code: 42 })
  yield* Effect.fail(new Peripheral.PeripheralNotFound({ type: "modem" }))
})

Cc.runMain(program)
