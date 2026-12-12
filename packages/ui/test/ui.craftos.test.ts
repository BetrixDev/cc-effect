import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = (name: string) => join(import.meta.dirname, "..", "fixtures", `${name}.ts`);

const touch = (at: number, x: number, y: number) => ({ at, event: ["monitor_touch", "top", x, y] as const });

describe.skipIf(!(await hasJdk()))("@cc-effect/ui on a headless CC: Tweaked computer", () => {
  let panelCode = "";
  let clockCode = "";
  let fillCode = "";

  beforeAll(() => {
    panelCode = build({ entry: fixture("panel") }).code;

    clockCode = build({ entry: fixture("clock") }).code;

    fillCode = build({ entry: fixture("fill") }).code;
  });

  it("lays out a component on a monitor and runs touches through update", async () => {
    const run = await runOnCraftOS(panelCode, {
      monitor: true,
      tickMs: 5,
      seconds: 3,
      events: [touch(500, 7, 8), touch(1000, 7, 8), touch(1500, 3, 8)],
      ready: "REACTOR",
      until: "Level 6/10",
    });

    expect(run.ending).toBe("done");

    const lines = run.monitor?.map((line) => line.trimEnd());

    expect(lines?.slice(0, 8)).toStrictEqual([
      "",
      "                REACTOR",
      "",
      "",
      "",
      " Level 6/10",
      "",
      "  -   +",
    ]);
  });

  it("runs a component's subscriptions", async () => {
    const run = await runOnCraftOS(clockCode, { tickMs: 5, seconds: 3, until: "Ticks: 3" });

    expect(run.ending).toBe("done");
    expect(run.screen[0]).toBe("Ticks: 3");
  });

  it("gives a `fill` child the space left beside a child sized to its content", async () => {
    const run = await runOnCraftOS(fillCode, { tickMs: 5, seconds: 3, until: "laid out" });

    expect(run.ending).toBe("done");
    expect(run.screen).toContain("board 1 1 12 3");
    expect(run.screen).toContain("panel 13 1 40 3");
  });
});
