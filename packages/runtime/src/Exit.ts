/** The outcome of running an effect: a success value or a typed failure. */
export type Exit<A, E> =
  | { readonly _tag: "Success"; readonly value: A }
  | { readonly _tag: "Failure"; readonly error: E };

/** A successful exit. */
export const succeed = <A>(value: A) => ({ _tag: "Success", value }) satisfies Exit<A, never>;

/** A failed exit. */
export const fail = <E>(error: E) => ({ _tag: "Failure", error }) satisfies Exit<never, E>;
