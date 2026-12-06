import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = join(import.meta.dirname, "..", "fixtures", "pose.ts");

describe.skipIf(!(await hasJdk()))("Pose, crafting and GPS on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: fixture }).code;
  });

  it("tracks, navigates, calibrates and restores simulated turtles", async () => {
    const run = await runOnCraftOS(code, {
      tickMs: 5,
      seconds: 30,
      ready: "pose ready",
      until: "pose done",
    });

    const trace = run.output
      .split(/\r?\n/u)
      .filter((line) => line.includes(": ok") || line.includes(": error"));

    expect(run.ending, run.output).toBe("done");

    expect(trace, run.output).toStrictEqual([
      "gps without a modem: error NoGpsFix",
      "craft check: ok done",
      "craft: ok minecraft:stickx8",
      "craft sticks: error NoRecipe",
      "craft without table: error NoWorkbench",
      "start: ok 0,0,0 north",
      "by hand: ok 0,0,-1 west",
      "changes: ok 0,0,0 north | 0,0,-1 north | 0,0,-1 west",
      "around the stone: ok 2,0,-2 east",
      "up past the zombie: ok 2,2,-2 east",
      "into the stone: error Blocked",
      "blocked at: ok 0,0,-3 north",
      "dig through: ok 0,0,-5 north",
      "bedrock: error Blocked",
      "face: ok 0,0,-5 west",
      "truth: ok 0,0,-5 west",
      "calibrate: ok 100,64,-20 east",
      "calibrated truth: ok 100,64,-20 east",
      "calibrate without gps: error NoGpsFix",
      "first run: ok 10,5,13 south",
      "next run: ok 10,5,13 south",
      "cut off after moving: ok 10,5,14 south",
      "cut off before moving: ok 10,5,13 south",
      "too far: error NotEnoughFuel",
      "did not move: ok 0,0,0 north",
      "refuel from coal: ok minecraft:chestx1,minecraft:coalx2",
      "arrived: ok 0,0,-5 north",
      "no coal left to burn: error NotEnoughFuel",
    ]);

    const screen = run.screen.join("").replaceAll(/[\s|]/gu, "");

    expect(screen, run.output).toContain("ERROROutOfFuel:direction=upmoved=2");

    expect(screen, run.output).toContain("ERRORError:boom");

    expect(run.screen.join("\n"), run.output).not.toContain(".lua:");
  });
});
