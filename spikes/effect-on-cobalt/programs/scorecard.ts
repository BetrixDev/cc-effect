import * as Effect from "./effect/Effect.ts"
import * as Layer from "./effect/Layer.ts"
import * as Context from "./effect/Context.ts"
import * as Fiber from "./effect/Fiber.ts"
import * as Queue from "./effect/Queue.ts"
import * as Stream from "./effect/Stream.ts"
import * as Schedule from "./effect/Schedule.ts"
import * as Schema from "./effect/Schema.ts"
import * as Ref from "./effect/Ref.ts"
import * as Data from "./effect/Data.ts"
declare const print: (this: void, ...a: Array<unknown>) => void

class Counter extends Context.Service<Counter, { readonly next: Effect.Effect<number> }>()("Counter") {}
const CounterLive = Layer.effect(Counter, Effect.gen(function*() {
  const ref = yield* Ref.make(0)
  return { next: Ref.updateAndGet(ref, (n) => n + 1) }
}))
class Boom extends Data.TaggedError("Boom")<{ readonly n: number }> {}

const checks: Array<[string, Effect.Effect<unknown, unknown, Counter>]> = [
  ["succeed+map+flatMap", Effect.succeed(1).pipe(Effect.map((n) => n + 1), Effect.flatMap((n) => Effect.succeed(n * 10)))],
  ["service via Layer", Effect.gen(function*() { const c = yield* Counter; yield* c.next; return yield* c.next })],
  ["tagged error + catchTag", Effect.fail(new Boom({ n: 7 })).pipe(Effect.catchTag("Boom", (e) => Effect.succeed(`caught ${e.n}`)))],
  ["fork/join", Effect.gen(function*() { const f = yield* Effect.forkChild(Effect.sleep(500).pipe(Effect.as("joined"))); return yield* Fiber.join(f) })],
  ["interrupt", Effect.gen(function*() { const f = yield* Effect.forkChild(Effect.never); yield* Fiber.interrupt(f); return "interrupted" })],
  ["forEach concurrency 3", Effect.forEach([1, 2, 3, 4, 5], (n) => Effect.sleep(100 * n).pipe(Effect.as(n * n)), { concurrency: 3 })],
  ["race", Effect.race(Effect.sleep(300).pipe(Effect.as("slow")), Effect.sleep(100).pipe(Effect.as("fast")))],
  ["timeout", Effect.sleep(5000).pipe(Effect.timeout(200), Effect.catch(() => Effect.succeed("timed out")))],
  ["Queue", Effect.gen(function*() { const q = yield* Queue.unbounded<number>(); yield* Queue.offer(q, 1); yield* Queue.offer(q, 2); return [yield* Queue.take(q), yield* Queue.take(q)] })],
  ["Schedule.recurs", Effect.gen(function*() { const r = yield* Ref.make(0); yield* Effect.repeat(Ref.update(r, (n) => n + 1), Schedule.recurs(3)); return yield* Ref.get(r) })],
  ["Stream", Stream.range(1, 5).pipe(Stream.map((n) => n * 2), Stream.filter((n) => n > 4), Stream.runCollect)],
  ["Schema decode", Effect.sync(() => Schema.decodeUnknownSync(Schema.Struct({ a: Schema.Number, b: Schema.String }))({ a: 1, b: "x" }))],
  ["Schema decode failure", Effect.sync(() => { try { Schema.decodeUnknownSync(Schema.Struct({ a: Schema.Number }))({ a: "nope" }); return "no error?!" } catch (e: any) { return "rejected: " + String(e.message).slice(0, 60) } })],
  ["Duration string", Effect.sleep("1 second").pipe(Effect.as("slept 1 second"))],
  ["acquireRelease", Effect.gen(function*() { const log: Array<string> = []; yield* Effect.scoped(Effect.acquireRelease(Effect.sync(() => log.push("acquire")), () => Effect.sync(() => { log.push("release") }))); return log.join(",") })],
]

const show = (v: unknown): string => Array.isArray(v) ? "[" + v.map(show).join(",") + "]" : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)
const runAll = Effect.gen(function*() {
  for (const [name, check] of checks) {
    const exit = yield* Effect.exit(check)
    if (exit._tag === "Success") print("PASS", name, "=>", show(exit.value))
    else print("FAIL", name, "=>", exit.cause.reasons.map((r: any) => r._tag + ": " + String(r.defect?.message ?? r.defect ?? r.error?._tag ?? r.error)).join("; "))
  }
}).pipe(Effect.provide(CounterLive))
Effect.runFork(runAll).addObserver((exit: any) => { print("runAll exit:", exit._tag); if (exit._tag === "Failure") for (const r of exit.cause.reasons) print("  ", r._tag, String(r.defect?.message ?? r.defect ?? r.error)) })
