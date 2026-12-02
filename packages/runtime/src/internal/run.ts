import * as Exit from "../Exit";
import { succeed } from "./constructors";
import type { AnyEffect, Effect } from "./core";

type Frame =
  | { readonly _tag: "OnSuccess"; readonly f: (this: void, a: unknown) => AnyEffect }
  | { readonly _tag: "OnFailure"; readonly f: (this: void, e: unknown) => AnyEffect };

const unwind = (stack: Array<Frame>, tag: Frame["_tag"], value: unknown) => {
  for (let frame = stack.pop(); frame !== undefined; frame = stack.pop()) {
    if (frame._tag === tag) {
      return frame.f(value);
    }
  }

  return undefined;
};

/**
 * Runs an effect to completion on the current coroutine. `Await` becomes `coroutine.yield(filter)`,
 * exactly what `os.pullEvent` does, so it composes with `parallel.*` and the dev agent's scheduler.
 */
export const runSync = <A, E>(effect: Effect<A, E>) => {
  const stack: Array<Frame> = [];
  let current: AnyEffect = effect;

  for (;;) {
    const op = current.op;

    switch (op._tag) {
      case "Succeed": {
        const next = unwind(stack, "OnSuccess", op.value);

        if (next === undefined) {
          return Exit.succeed(op.value as A);
        }

        current = next;

        break;
      }
      case "Fail": {
        const next = unwind(stack, "OnFailure", op.error);

        if (next === undefined) {
          return Exit.fail(op.error as E);
        }

        current = next;

        break;
      }
      case "Sync": {
        current = succeed(op.thunk());

        break;
      }
      case "FlatMap": {
        stack.push({ _tag: "OnSuccess", f: op.f });

        current = op.self;

        break;
      }
      case "CatchAll": {
        stack.push({ _tag: "OnFailure", f: op.f });

        current = op.self;

        break;
      }
      case "Await": {
        // WARNING: CC events are multi-value; only `[...multiReturn()]` captures them all under TSTL.
        const event: ReadonlyArray<unknown> = [...coroutine.yield(op.filter)];

        current = succeed(event);

        break;
      }
    }
  }
};

/** Program entry point: runs the effect and reports an unhandled failure CC-style. */
export const runMain = <A, E>(effect: Effect<A, E>) => {
  const exit = runSync(effect);

  if (exit._tag === "Failure") {
    printError(`Unhandled failure: ${textutils.serialise(exit.error)}`);
  }
};
