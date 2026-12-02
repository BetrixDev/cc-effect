import { Effect } from "@cc-effect/runtime";

export const print = (...values: ReadonlyArray<string | number | boolean>) =>
  Effect.sync(() => {
    globalThis.print(...values);
  });

export const printError = (message: string) =>
  Effect.sync(() => {
    globalThis.printError(message);
  });

export const clear = Effect.sync(() => {
  term.clear();

  term.setCursorPos(1, 1);
});
