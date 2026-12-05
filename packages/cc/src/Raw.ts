import * as Data from "effect/Data";
import * as Effect from "effect/Effect";

/** What a raw CC call threw: its message, without the `file:line: ` CC puts in front. */
export class RawCallError extends Data.TaggedError("RawCallError")<{
  readonly message: string;
  readonly error: unknown;
}> {}

interface JobRunner {
  run<A>(
    this: JobRunner,
    job: (this: void) => A,
    succeed: (value: A) => void,
    fail: (error: unknown) => void,
  ): (this: void) => void;
}

declare const __cc: JobRunner;

const messageOf = (error: unknown) => {
  if (typeof error !== "string") {
    return String(error);
  }

  const [rest] = string.match(error, "^[^:]*:%d+: (.*)$");

  return rest ?? error;
};

/**
 * Runs raw CC code as an Effect, in its own coroutine. Code that yields to CC inside (main-thread
 * peripheral methods such as an inventory's `list`, a drive's methods, `sleep`, `http.get`) waits
 * for its events while every other fiber keeps running and no event is lost. Code that doesn't
 * yield completes at once. Interrupting the Effect abandons the call: its result is ignored (a
 * main-thread task CC already queued still runs).
 *
 * Use this, not a bare call in `Effect.gen`: a generator body is a coroutine too, so a call that
 * yields there hands its yield to Effect instead of CC, and the program dies.
 */
export const call = <A>(f: (this: void) => A): Effect.Effect<A, RawCallError> =>
  Effect.callback<A, RawCallError>((resume) => {
    const abandon = __cc.run(
      f,
      (value) => {
        resume(Effect.succeed(value));
      },
      (error) => {
        resume(Effect.fail(new RawCallError({ message: messageOf(error), error })));
      },
    );

    return Effect.sync(abandon);
  });
