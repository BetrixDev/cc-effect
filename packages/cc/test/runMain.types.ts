import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { CcRuntime, Term } from "../src/index.ts";

class Greeting extends Context.Service<Greeting, { readonly text: string }>()("Greeting") {}

const greet = Effect.gen(function* () {
  const { text } = yield* Greeting;
  const screen = yield* Term.Term;

  yield* screen.print(text);
});

const greetingOnScreen = Layer.effect(
  Greeting,
  Effect.gen(function* () {
    const screen = yield* Term.Term;

    return { text: `hello in colour: ${String(screen.redirect.isColour())}` };
  }),
);

export const provided = () => CcRuntime.runMain(greet, { layer: greetingOnScreen });

const termOnlyProgram = Effect.gen(function* () {
  const screen = yield* Term.Term;

  yield* screen.print("hi");
});

export const termOnly = () => CcRuntime.runMain(termOnlyProgram);

// @ts-expect-error Greeting is not provided
export const missing = () => CcRuntime.runMain(greet); // oxlint-disable-line effecttsgo/missing-effect-context

