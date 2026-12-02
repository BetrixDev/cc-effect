import { Term } from "@cc-effect/cc";
import { Effect } from "@cc-effect/runtime";

const program = Effect.gen(function* () {
  yield* Term.clear;

  yield* Term.print("Hello from Effect on CC: Tweaked!");

  for (let tick = 1; tick <= 5; tick++) {
    yield* Effect.sleep(1);

    yield* Term.print(`tick ${tick}`);
  }
});

Effect.runMain(program);
