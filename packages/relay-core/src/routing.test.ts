import { ComputerId } from "@cc-effect/protocol";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { rejected, routeFromAgent, routeFromDev } from "./routing.ts";

const a = ComputerId.make(1);
const b = ComputerId.make(2);

describe("routeFromDev", () => {
  it.effect("broadcasts when `to` is omitted", () =>
    Effect.gen(function* () {
      const out = yield* routeFromDev(`{"message":{"_tag":"Stop"}}`, [a, b]);

      expect(out.map((o) => o.to)).toEqual([
        { role: "agent", id: a },
        { role: "agent", id: b },
      ]);
    }),
  );

  it.effect("targets only addressed agents", () =>
    Effect.gen(function* () {
      const out = yield* routeFromDev(`{"to":[2],"message":{"_tag":"Stop"}}`, [a, b]);

      expect(out).toHaveLength(1);
    }),
  );

  it.effect("escapes non-ASCII so CC receives pure ASCII", () =>
    Effect.gen(function* () {
      const message = { _tag: "Eval", reqId: "1", code: "print('é😀')" };
      const out = yield* routeFromDev(JSON.stringify({ message }), [a]);
      const frame = out[0]?.frame ?? "";

      const escaped = ["u00e9", "ud83d", "ude00"].map((code) => String.fromCodePoint(92) + code).join("");

      expect(frame).toContain(escaped);
      expect(JSON.parse(frame)).toEqual(message);
    }),
  );

  it.effect("refuses a frame that would be over CC's websocket limit", () =>
    Effect.gen(function* () {
      const message = { _tag: "Eval", reqId: "1", code: "é".repeat(30_000) };
      const error = yield* Effect.flip(routeFromDev(JSON.stringify({ message }), [a]));

      expect(String(error.cause)).toContain("websocket limit");
    }),
  );

  it.effect("refuses an oversized inbound frame before decoding it", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(routeFromAgent(a, "x".repeat(300 * 1024)));

      expect(String(error.cause)).toContain("over the relay's");
    }),
  );

  it.effect("rejects malformed frames", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(routeFromDev("nope", [a]));

      expect(error._tag).toBe("MalformedFrame");
    }),
  );
});

describe("rejected", () => {
  it.effect("tells the dev side which agent sent a bad frame", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(routeFromAgent(a, `{"_tag":"Hello"}`));
      const out = yield* rejected(error);
      const inbound: unknown = JSON.parse(out.frame);

      expect(out.to).toEqual({ role: "dev" });
      expect(inbound).toMatchObject({ from: null, message: { _tag: "Rejected", id: 1 } });
    }),
  );
});

describe("routeFromAgent", () => {
  it.effect("stamps the sender id", () =>
    Effect.gen(function* () {
      const out = yield* routeFromAgent(a, `{"_tag":"ProgramExited","ok":true}`);

      expect(JSON.parse(out.frame)).toMatchObject({ from: 1 });
    }),
  );
});
