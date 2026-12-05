import * as Data from "effect/Data";

/** No attached peripheral is of this type (or, with `peripheral`, nothing is attached under that name). */
export class PeripheralNotFound extends Data.TaggedError("PeripheralNotFound")<{
  readonly type: string;
  readonly peripheral?: string | undefined;
}> {}

/** The peripheral attached under this name is not of the expected type. */
export class PeripheralTypeMismatch extends Data.TaggedError("PeripheralTypeMismatch")<{
  readonly peripheral: string;
  readonly expected: string;
  readonly actual: ReadonlyArray<string>;
}> {}

/** The peripheral was detached before or during the call. */
export class PeripheralDetached extends Data.TaggedError("PeripheralDetached")<{
  readonly peripheral: string;
}> {}

/** A peripheral method threw (bad arguments, a missing target, ...), or returned something unexpected. */
export class PeripheralCallError extends Data.TaggedError("PeripheralCallError")<{
  readonly peripheral: string;
  readonly method: string;
  readonly message: string;
}> {}

/** What any call on a peripheral can fail with. */
export type PeripheralFailure = PeripheralDetached | PeripheralCallError;
