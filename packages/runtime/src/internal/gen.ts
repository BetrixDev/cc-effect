import { flatMap } from "./combinators";
import { asVoid, succeed } from "./constructors";
import type { AnyEffect, Effect } from "./core";

type ErrorOf<T> = T extends Effect<infer _A, infer E, infer _R> ? E : never;

type ContextOf<T> = T extends Effect<infer _A, infer _E, infer R> ? R : never;

/** Generator syntax with the same shape as `effect`'s `Effect.gen`; TSTL lowers generators to coroutines. */
export const gen = <Eff extends AnyEffect, A>(body: () => Generator<Eff, A, unknown>) =>
  flatMap(() => {
    const iterator = body();

    const step = (input: unknown): AnyEffect => {
      const result = iterator.next(input);

      return result.done === true ? succeed(result.value) : flatMap(step)(result.value);
    };

    return step(undefined);
  })(asVoid) as Effect<A, ErrorOf<Eff>, ContextOf<Eff>>;
