import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

describe.skipIf(!(await hasJdk()))("the storage example on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code;
  });

  it("shows item totals on the monitor and answers on its modem", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: true,
      tickMs: 5,
      until: "diamond pickaxe",
      seconds: 20,
    });

    expect(run.ending, run.output).toBe("done");

    expect(run.monitor?.slice(0, 4).map((line) => line.replaceAll(/ +/gu, " ").trim())).toStrictEqual([
      "Storage: 1 inventories",
      "cobblestone 64",
      "oak log 12",
      "diamond pickaxe 1",
    ]);

    expect(run.screen.some((line) => line.includes("answering on channel 7"))).toBe(true);
  });
});
