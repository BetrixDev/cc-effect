import * as Effect from "effect/Effect";

/** Appends `line` to trace.txt, which the headless runner prints after the screen. */
export const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

/** `ok <shown value>`, or `error <tag>`. */
export const outcome = <A, E extends { readonly _tag: string }>(
  effect: Effect.Effect<A, E>,
  show: (value: A) => string,
) =>
  effect.pipe(
    Effect.map((value) => `ok ${show(value)}`),
    Effect.catch((error) => Effect.succeed(`error ${error._tag}`)),
  );

/** Records `label: <outcome>`. */
export const trace = <A, E extends { readonly _tag: string }>(
  label: string,
  effect: Effect.Effect<A, E>,
  show: (value: A) => string = (value) => `${textutils.serialise(value, { compact: true })}`,
) => Effect.flatMap(outcome(effect, show), (line) => record(`${label}: ${line}`));
