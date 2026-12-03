import { CcRuntime, Term } from "@cc-effect/cc";
import * as Effect from "effect/Effect";

const program = Effect.gen(function* () {
  const screen = yield* Term.Term;

  yield* screen.clear;

  yield* screen.print("Hello from Effect on CC: Tweaked!").pipe(screen.withColours({ text: "yellow" }));

  for (let tick = 1; tick <= 5; tick++) {
    yield* Effect.sleep("1 second");

    yield* Effect.log(`tick ${tick}`);
  }
});

CcRuntime.runMain(program);
