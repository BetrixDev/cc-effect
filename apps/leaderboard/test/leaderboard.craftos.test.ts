import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const screen = (lines: ReadonlyArray<string> | undefined) =>
  (lines ?? []).map((line) => line.trimEnd()).join("\n");

describe.skipIf(!(await hasJdk()))("the Leaderboard on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code;
  });

  it("shows the first board on the monitor, formatted and ranked", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "cceffect",
      monitorSize: [39, 12],
      tickMs: 5,
      seconds: 20,
      until: "1h 0m",
    });

    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");

    expect(monitor).toContain("Play time");

    expect(monitor).toContain("1/5");

    expect(monitor).toMatch(/1\. Alex +2h 0m/u);

    expect(monitor).toMatch(/2\. Steve +1h 0m/u);

    expect(monitor).toContain("updated");
  });

  it("cycles to a scoreboard board, and to team only with a Claim Link", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "cceffect",
      monitorSize: [39, 12],
      files: {
        "leaderboard/config": `{ boards = { { title = "Deaths", type = "minecraft:custom", id = "minecraft:deaths" }, { title = "Kills", objective = "kills" } }, seconds = 3, membersOnly = true }`,
      },
      tickMs: 5,
      seconds: 20,
      until: "Kills",
    });

    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");

    expect(monitor).toContain("2/2");

    expect(monitor).toMatch(/1\. Alex +7/u);

    expect(monitor).toMatch(/2\. Steve +5/u);

    expect(monitor).not.toContain("#global");

    expect(monitor).toContain("team only");
  });
});
