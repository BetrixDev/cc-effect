import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

class Counter extends Context.Service<Counter, { readonly next: Effect.Effect<number> }>()("Counter") {}

const CounterLive = Layer.effect(
  Counter,
  Effect.gen(function* () {
    const ref = yield* Ref.make(0);

    return { next: Ref.updateAndGet(ref, (n) => n + 1) };
  }),
);

class Boom extends Data.TaggedError("Boom")<{ readonly n: number }> {}

const Pair = Schema.Struct({ a: Schema.Finite, b: Schema.String });

const checks: ReadonlyArray<readonly [string, Effect.Effect<unknown, unknown, Counter>]> = [
  [
    "succeed+map+flatMap",
    Effect.succeed(1).pipe(
      Effect.map((n) => n + 1),
      Effect.flatMap((n) => Effect.sync(() => n * 10)),
    ),
  ],
  [
    "service via Layer",
    Effect.gen(function* () {
      const counter = yield* Counter;

      yield* counter.next;

      return yield* counter.next;
    }),
  ],
  [
    "tagged error + catchTag",
    Effect.fail(new Boom({ n: 7 })).pipe(Effect.catchTag("Boom", (e) => Effect.succeed(`caught ${e.n}`))),
  ],
  [
    "fork/join",
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(Effect.sleep("500 millis").pipe(Effect.as("joined")));

      return yield* Fiber.join(fiber);
    }),
  ],
  [
    "interrupt",
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(Effect.never);

      yield* Fiber.interrupt(fiber);

      return "interrupted";
    }),
  ],
  [
    "forEach concurrency 3",
    Effect.forEach([1, 2, 3, 4, 5], (n) => Effect.sleep(`${100 * n} millis`).pipe(Effect.as(n * n)), {
      concurrency: 3,
    }),
  ],
  [
    "race",
    Effect.race(
      Effect.sleep("300 millis").pipe(Effect.as("slow")),
      Effect.sleep("100 millis").pipe(Effect.as("fast")),
    ),
  ],
  [
    "timeout",
    Effect.sleep("5 seconds").pipe(
      Effect.timeout("200 millis"),
      Effect.orElseSucceed(() => "timed out"),
    ),
  ],
  [
    "Queue",
    Effect.gen(function* () {
      const queue = yield* Queue.unbounded<number>();

      yield* Queue.offer(queue, 1);

      yield* Queue.offer(queue, 2);

      return [yield* Queue.take(queue), yield* Queue.take(queue)];
    }),
  ],
  [
    "Schedule.recurs",
    Effect.gen(function* () {
      const ref = yield* Ref.make(0);

      yield* Effect.repeat(
        Ref.update(ref, (n) => n + 1),
        Schedule.recurs(3),
      );

      return yield* Ref.get(ref);
    }),
  ],
  [
    "Stream",
    Stream.range(1, 5).pipe(
      Stream.map((n) => n * 2),
      Stream.filter((n) => n > 4),
      Stream.runCollect,
    ),
  ],
  ["Schema decode", Schema.decodeEffect(Pair)({ a: 1, b: "x" })],
  [
    "Schema decode failure",
    Schema.decodeUnknownEffect(Pair)({ a: "nope", b: "x" }).pipe(
      Effect.match({
        onFailure: (e) => `rejected: ${e.message.split("\n")[0] ?? ""}`,
        onSuccess: () => "accepted",
      }),
    ),
  ],
  ["Duration string", Effect.sleep("1 second").pipe(Effect.as("slept 1 second"))],
  [
    "acquireRelease",
    Effect.gen(function* () {
      const log: Array<string> = [];

      yield* Effect.scoped(
        Effect.acquireRelease(
          Effect.sync(() => log.push("acquire")),
          () => Effect.sync(() => log.push("release")),
        ),
      );

      return log.join(",");
    }),
  ],
];

const runAll = Effect.gen(function* () {
  for (const [name, check] of checks) {
    const exit = yield* Effect.exit(check);

    print(
      Exit.isSuccess(exit) ? "PASS" : "FAIL",
      name,
      Exit.isSuccess(exit) ? JSON.stringify(exit.value) : String(exit.cause),
    );
  }
}).pipe(Effect.provide(CounterLive));

Effect.runFork(runAll);
