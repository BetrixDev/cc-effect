import { Effect } from "@cc-effect/runtime";

/** No attached peripheral matched the requested type. */
export interface PeripheralNotFound {
  readonly _tag: "PeripheralNotFound";
  readonly type: string;
}

/** `peripheral.find` that fails with `PeripheralNotFound` instead of returning nil; yields the first match. */
export const find = (type: string) =>
  Effect.gen(function* () {
    const found = yield* Effect.sync(() => {
      const [first] = peripheral.find(type);

      return first;
    });

    if (found === undefined) {
      return yield* Effect.fail<PeripheralNotFound>({ _tag: "PeripheralNotFound", type });
    }

    return found;
  });
