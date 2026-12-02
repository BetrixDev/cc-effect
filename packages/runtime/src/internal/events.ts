import { sync } from "./constructors";
import { make } from "./core";
import { gen } from "./gen";

/** Waits for the next CC event (`os.pullEvent`), optionally filtered by name. */
export const pullEvent = (filter?: string) =>
  make<ReadonlyArray<unknown>, never, never>({ _tag: "Await", filter });

/** Sleeps using a CC timer, in seconds like CC's own `sleep`. */
export const sleep = (seconds: number) =>
  gen(function* () {
    const id = yield* sync(() => os.startTimer(seconds));

    for (;;) {
      const [, timerId] = yield* pullEvent("timer");

      if (timerId === id) {
        return;
      }
    }
  });
