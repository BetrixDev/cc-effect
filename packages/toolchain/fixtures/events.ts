import { CcRuntime, Events } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

const redstone = Events.stream("redstone").pipe(Stream.runForEach(() => Effect.log("redstone changed")));

const typed = Events.stream("char").pipe(
  Stream.map(([, char]) => String(char)),
  Stream.take(3),
  Stream.runCollect,
  Effect.map((chars) => chars.join("")),
);

const ticker = Effect.log("tick").pipe(Effect.repeat(Schedule.spaced("1 second")));

const busyWork = Effect.forEach(
  Array.from({ length: 50_000 }, (_, i) => i),
  (i) => Effect.succeed(i * 2),
  { discard: true },
);

const program = Effect.gen(function* () {
  yield* Effect.log("started");

  yield* Effect.forkChild(redstone);

  yield* Effect.forkChild(ticker);

  const word = yield* typed;

  yield* Effect.log(`typed: ${word}`);

  yield* busyWork;

  yield* Effect.log("busy work done");

  return yield* Effect.never;
}).pipe(Effect.ensuring(Effect.log("cleanup ran")));

CcRuntime.runMain(program);
