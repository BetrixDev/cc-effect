import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

describe.skipIf(!(await hasJdk()))("Effect RPC over a modem on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code;
  });

  it("serves and calls storage over the loopback modem: a call, a typed error and a stream", async () => {
    const run = await runOnCraftOS(code, { peripherals: true, tickMs: 5, until: "rpc done", seconds: 30 });

    expect(run.ending, run.output).toBe("done");

    const unwrappedScreen = run.screen.join("");

    expect(unwrappedScreen).toContain("Count oak_log = 12");
    expect(unwrappedScreen).toContain("Count dirt = ItemNotFound(minecraft:dirt)");
    expect(unwrappedScreen).toContain("List minecraft:cobblestone x64");
    expect(unwrappedScreen).toContain("List minecraft:oak_log x12");
  });
});
