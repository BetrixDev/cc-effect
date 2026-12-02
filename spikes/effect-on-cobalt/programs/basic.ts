import * as Effect from "./effect/Effect.ts"
declare const print: (this: void, ...a: Array<unknown>) => void
print("main: start")
const program = Effect.gen(function*() {
  print("gen: start")
  yield* Effect.sleep(1000)
  print("gen: after sleep")
  yield* Effect.log("hello from Effect.log")
  return 42
})
const fiber = Effect.runFork(program)
fiber.addObserver((exit: any) => { print("exit:", exit._tag, exit.value); if (exit._tag === "Failure") for (const r of exit.cause.reasons) { const e = r.defect ?? r.error; print("  reason:", r._tag, typeof e === "object" && e !== null ? (e.message ?? e._tag) : e, typeof e === "object" && e !== null ? e.stack : "") } })
print("main: forked")
