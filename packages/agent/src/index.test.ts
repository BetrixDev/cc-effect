import { describe, expect, it } from "@effect/vitest";

import { renderAgent } from "./index.ts";

describe("renderAgent", () => {
  it("fills every placeholder", () => {
    const lua = renderAgent({
      relayWsUrl: "wss://relay.test/ws/agent/abc",
      agentSecret: 'se"cret',
      installUrl: "https://relay.test/s/abc",
    });

    expect(lua).not.toMatch(/__[A-Z_]+__/u);
    expect(lua).toContain(String.raw`se\"cret`);
  });
});
