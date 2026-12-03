import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import type * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Runtime from "effect/Runtime";
import * as CcLogger from "./CcLogger.ts";
import * as Events from "./Events.ts";
import * as Term from "./Term.ts";

const INTERRUPTED = 130;

const run = Runtime.makeRunMain(({ fiber, teardown }) => {
  const onTerminate = () => fiber.interruptUnsafe();

  Events.target.addEventListener("terminate", onTerminate);

  fiber.addObserver((exit: Exit.Exit<unknown, unknown>) => {
    Events.target.removeEventListener("terminate", onTerminate);

    teardown(exit, (code) => {
      if (code === INTERRUPTED) {
        printError("Terminated");
      } else if (code !== 0) {
        printError(`exit code ${code}`);
      }
    });
  });
});

/** The services every program gets: the computer's screen as `Term`, and logs written to it. */
export const layer: Layer.Layer<Term.Term> = Layer.merge(
  Term.layer,
  CcLogger.layer.pipe(Layer.provide(Term.layer)),
);

const reportFailure = (cause: Cause.Cause<unknown>) =>
  Cause.hasInterruptsOnly(cause) || !Runtime.getErrorReported(Cause.squash(cause))
    ? Effect.void
    : Effect.logError(cause);

/**
 * Runs a program's main Effect with {@link layer} provided. A CC `terminate` event (Ctrl+T)
 * interrupts it, so finalizers run before it exits and "Terminated" is printed, as CC does. A
 * failure is logged through the CC logger and its exit code printed.
 */
export const runMain = <A, E>(effect: Effect.Effect<A, E, Term.Term>) =>
  run(effect.pipe(Effect.tapCause(reportFailure), Effect.provide(layer)), { disableErrorReporting: true });
