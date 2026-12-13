import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const touch = (at: number, x: number, y: number) => ({ at, event: ["monitor_touch", "top", x, y] as const });

const play = (at: number) => touch(at, 26, 6);

const screen = (lines: ReadonlyArray<string> | undefined) => (lines ?? []).join("\n");

describe.skipIf(!(await hasJdk()))("Snake on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code;
  });

  it("plays a round from PLAY to a saved top score", async () => {
    const run = await runOnCraftOS(code, {
      monitor: true,
      monitorSize: [52, 19],
      tickMs: 5,
      seconds: 4,
      ready: "No scores yet",
      until: "1. CAA",
      events: [play(300), touch(9000, 19, 7), touch(9500, 19, 7), touch(10_000, 26, 15)],
    });

    expect(run.ending, run.output).toBe("done");
    expect(run.output).toContain("Snake is running on top.");
    expect(screen(run.monitor)).toContain("TOP SCORES");
    expect(screen(run.monitor)).toMatch(/1\. CAA +\d+/u);
  });

  it("shows saved scores and turns with the D-pad", async () => {
    const run = await runOnCraftOS(code, {
      monitor: true,
      monitorSize: [52, 19],
      tickMs: 5,
      seconds: 4,
      files: { "snake/scores": '{ { name = "ZED", score = 7 }, { name = "AMY", score = 3 } }' },
      ready: "ZED",
      until: "GAME OVER",
      events: [play(300), touch(500, 42, 8)],
    });

    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");
    expect(monitor).toContain("SCORE 0");
    expect(monitor).toContain("BEST  7");
  });
});
