/**
 * A description of a computation that succeeds with `A`, fails with `E` and needs services `R`.
 * `R` is carried for API compatibility with `effect` but is not interpreted yet.
 */
export interface Effect<out A, out E = never, out R = never> {
  readonly op: Op;
  readonly "~A"?: () => A;
  readonly "~E"?: () => E;
  readonly "~R"?: () => R;
  [Symbol.iterator](): Generator<Effect<A, E, R>, A, unknown>;
}

/** Any effect, with every type parameter erased. */
export type AnyEffect = Effect<unknown, unknown, unknown>;

// WARNING: TSTL calls function-typed properties as methods (implicit self) unless they declare `this: void`.
/** The interpreter's primitive instruction set. `Await` suspends the fiber until a CC event arrives. */
export type Op =
  | { readonly _tag: "Succeed"; readonly value: unknown }
  | { readonly _tag: "Fail"; readonly error: unknown }
  | { readonly _tag: "Sync"; readonly thunk: (this: void) => unknown }
  | { readonly _tag: "FlatMap"; readonly self: AnyEffect; readonly f: (this: void, a: unknown) => AnyEffect }
  | { readonly _tag: "CatchAll"; readonly self: AnyEffect; readonly f: (this: void, e: unknown) => AnyEffect }
  | { readonly _tag: "Await"; readonly filter: string | undefined };

/** Wraps a primitive op as an `Effect` that can be `yield*`-ed inside `Effect.gen`. */
export const make = <A, E, R>(op: Op) => {
  const self: Effect<A, E, R> = {
    op,
    *[Symbol.iterator]() {
      return (yield self) as A;
    },
  };

  return self;
};
