import { describe, expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { takeToken, THROTTLE_NOTICE_INTERVAL_MS } from "./throttle.ts";
import type { ThrottleState, ThrottleVerdict } from "./throttle.ts";
import { devProtocolProblem, MIN_DEV_PROTOCOL } from "./version.ts";

const rate = { burst: 3, perSecond: 1 };

const run = (times: ReadonlyArray<number>) => {
  let state: ThrottleState | undefined;
  const verdicts: Array<ThrottleVerdict> = [];

  for (const now of times) {
    const [verdict, next] = takeToken(state, rate, now);

    verdicts.push(verdict);

    state = next;
  }

  return verdicts;
};

describe("takeToken", () => {
  it("allows a burst, then drops and notifies once", () => {
    expect(run([0, 0, 0, 0, 0, 0])).toEqual(["allow", "allow", "allow", "dropAndNotify", "drop", "drop"]);
  });

  it("refills at the configured rate", () => {
    expect(run([0, 0, 0, 0, 1000, 1000])).toEqual([
      "allow",
      "allow",
      "allow",
      "dropAndNotify",
      "allow",
      "drop",
    ]);
  });

  it("notifies again after the notice interval", () => {
    const later = THROTTLE_NOTICE_INTERVAL_MS;

    expect(run([0, 0, 0, 0, later - 1, later - 1, later - 1, later - 1, later - 1]).at(-1)).toBe("drop");
    expect(run([0, 0, 0, 0, 1, 1, 1, later, later, later, later]).at(-1)).toBe("dropAndNotify");
  });
});

describe("devProtocolProblem", () => {
  it("accepts the current protocol", () => {
    expect(Option.isNone(devProtocolProblem(String(MIN_DEV_PROTOCOL)))).toBe(true);
  });

  it("refuses a missing, malformed or future version", () => {
    expect(Option.isSome(devProtocolProblem(undefined))).toBe(true);
    expect(Option.isSome(devProtocolProblem("one"))).toBe(true);
    expect(Option.isSome(devProtocolProblem("999"))).toBe(true);
  });
});
