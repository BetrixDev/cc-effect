import { CcRuntime, Term } from "@cc-effect/cc";
import * as Effect from "effect/Effect";

CcRuntime.runMain(
  Effect.gen(function* () {
    const screen = yield* Term.Term;

    yield* screen.print("ticker started");

    for (let tick = 1; tick <= 3; tick++) {
      yield* Effect.sleep("1 second");

      yield* Effect.log(`tick ${tick}`);
    }
  }),
);
