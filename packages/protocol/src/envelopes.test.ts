import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { DevEnvelopeJson, DevInboundJson } from "./envelopes.ts";

describe("protocol", () => {
  it.effect("round-trips a dev envelope", () =>
    Effect.gen(function* () {
      const json = yield* Schema.encodeEffect(DevEnvelopeJson)({
        message: { _tag: "Restart", entry: "main.lua", args: [] },
      });

      const decoded = yield* Schema.decodeEffect(DevEnvelopeJson)(json);

      expect(decoded.message._tag).toBe("Restart");
    }),
  );

  it.effect("decodes what agent.lua sends", () =>
    Effect.gen(function* () {
      const raw = `{"from":7,"message":{"_tag":"Log","level":"info","text":"hi","ts":1}}`;
      const decoded = yield* Schema.decodeEffect(DevInboundJson)(raw);

      expect(decoded.from).toBe(7);
    }),
  );
});
