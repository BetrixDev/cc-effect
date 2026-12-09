import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

interface Failure {
  readonly _tag: string;
  readonly reason?: string;
  readonly message?: string;
}

const describe = (error: Failure) => {
  if (error.reason !== undefined) {
    return `${error._tag} ${error.reason}`;
  }

  return error.message === undefined ? error._tag : `${error._tag} ${error.message}`;
};

/** Runs `effect` and writes `<label>: ok <shown>` or `<label>: error <tag> <reason>` to trace.txt. */
export const trace = <A, E extends Failure>(
  label: string,
  effect: Effect.Effect<A, E>,
  show: (value: A) => string,
) =>
  effect.pipe(
    Effect.map((value) => `ok ${show(value)}`),
    Effect.catch((error) => Effect.succeed(`error ${describe(error)}`)),
    Effect.flatMap((line) => record(`${label}: ${line}`)),
  );

/** An option shown, or `none`. */
export const some = <A>(option: Option.Option<A>, show: (value: A) => string) =>
  Option.match(option, { onNone: () => "none", onSome: show });

/** Nothing worth showing. */
export const done = () => "done";
