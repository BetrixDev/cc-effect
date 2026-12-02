import { make } from "./core";

/** An effect that succeeds with `value`. */
export const succeed = <A>(value: A) => make<A, never, never>({ _tag: "Succeed", value });

/** An effect that fails with `error`. */
export const fail = <E>(error: E) => make<never, E, never>({ _tag: "Fail", error });

/** An effect that runs `thunk` when interpreted and succeeds with its result. */
export const sync = <A>(thunk: () => A) => make<A, never, never>({ _tag: "Sync", thunk });

/** An effect that succeeds with nothing. */
export const asVoid = succeed<void>(undefined);
