import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { build } from "./build.ts";
import { hasJdk, runOnCraftOS } from "./craftos.ts";
import { fixtureEvents } from "./test/fixtureEvents.ts";

const fixtures = join(import.meta.dirname, "..", "fixtures");

const runFixture = (fixture: string, options: Parameters<typeof runOnCraftOS>[1] = {}) =>
  runOnCraftOS(build({ entry: join(fixtures, `${fixture}.ts`) }).code, { tickMs: 5, ...options });

const withoutTime = (lines: ReadonlyArray<string>) =>
  lines.map((line) => line.replace(/^\d\d:\d\d:\d\d /u, ""));

describe.skipIf(!(await hasJdk()))("on a headless CC: Tweaked computer", () => {
  it("runs the scorecard", async () => {
    const run = await runFixture("scorecard");

    expect(run.ending).toBe("shut down");
    expect(run.screen.filter((line) => line.startsWith("PASS"))).toHaveLength(15);
    expect(run.screen).toContain("[headless] program returned");
  });

  it("drives timers and CC events as Streams, and runs finalizers on terminate", async () => {
    const run = await runFixture("events", { events: fixtureEvents });

    const screen = withoutTime(run.screen);

    expect(screen).toContain("INFO redstone changed");
    expect(screen).toContain("INFO typed: hi!");
    expect(screen).toContain("INFO cleanup ran");
    expect(screen).toContain("Terminated");
  });

  it("draws on a monitor", async () => {
    const run = await runFixture("screens", { monitor: true });

    expect(run.monitor?.slice(0, 2)).toStrictEqual(["Status (39x12)", "shielding: LOW"]);
    expect(withoutTime(run.screen)).toContain("WARN no printer attached");
  });

  it("runs an effect/ui component: clicks update its Model and it renders again", async () => {
    const clicks = [500, 1000, 1500].map((at) => ({ at, event: ["mouse_click", 1, 3, 2] as const }));

    const run = await runFixture("ui-counter", {
      events: clicks,
      ready: "Count: 0",
      until: "Count: 3",
      seconds: 3,
    });

    expect(run.ending).toBe("done");
    expect(run.screen.slice(0, 2)).toStrictEqual(["Count: 3", " Add one"]);
  });
});
