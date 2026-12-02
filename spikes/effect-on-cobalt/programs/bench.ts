import * as Effect from "./effect/Effect.ts"
import * as Fiber from "./effect/Fiber.ts"
import * as Stream from "./effect/Stream.ts"
declare const print: (this: void, ...a: Array<unknown>) => void
declare const __nanoTime: (this: void) => number
declare const __heapKB: ((this: void) => number) | undefined

const time = (label: string, n: number, eff: Effect.Effect<unknown>) => Effect.gen(function*() {
  const t0 = __nanoTime()
  yield* eff
  const ms = __nanoTime() - t0
  print(label, `${ms.toFixed(1)}ms`, `${(n / ms * 1000).toFixed(0)} ops/s`)
})
const N = 20000
const bench = Effect.gen(function*() {
  if (__heapKB) print("heap after load", `${__heapKB().toFixed(0)}KB`)
  for (let round = 1; round <= 3; round++) {
    print("-- round", round)
    yield* time("flatMap chain x" + N, N, Effect.gen(function*() { let e: Effect.Effect<number> = Effect.succeed(0); for (let i = 0; i < N; i++) e = Effect.flatMap(e, (n) => Effect.succeed(n + 1)); return yield* e }))
    yield* time("gen yield* x" + N, N, Effect.gen(function*() { let s = 0; for (let i = 0; i < N; i++) s += yield* Effect.succeed(i); return s }))
    yield* time("fork+join x2000", 2000, Effect.gen(function*() { const fs: Array<Fiber.Fiber<number>> = []; for (let i = 0; i < 2000; i++) fs.push(yield* Effect.forkChild(Effect.succeed(i))); for (const f of fs) yield* Fiber.join(f) }))
    yield* time("Stream range map runFold x" + N, N, Stream.range(1, N).pipe(Stream.map((n) => n * 2), Stream.runFold(() => 0, (a, b) => a + b)))
  }
  if (__heapKB) print("heap after bench", `${__heapKB().toFixed(0)}KB`)
})
Effect.runFork(bench).addObserver((exit: any) => { if (exit._tag === "Failure") for (const r of exit.cause.reasons) print("FAIL", String(r.defect?.message ?? r.defect ?? r.error)) })
