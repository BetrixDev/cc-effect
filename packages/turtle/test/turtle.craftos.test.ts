import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = join(import.meta.dirname, "..", "fixtures", "turtle.ts");

describe.skipIf(!(await hasJdk()))("@cc-effect/turtle on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: fixture }).code;
  });

  it("drives simulated turtles through the Turtle service", async () => {
    const run = await runOnCraftOS(code, {
      tickMs: 5,
      seconds: 30,
      ready: "turtle ready",
      until: "turtle done",
    });

    const trace = run.output
      .split(/\r?\n/u)
      .filter((line) => line.includes(": ok") || line.includes(": error"));

    expect(run.ending, run.output).toBe("done");

    expect(trace, run.output).toStrictEqual([
      "real turtle: error NotATurtle",
      "fuel: ok 0",
      "up without fuel: error OutOfFuel moved=0",
      "refuel until 100: ok 160",
      "coal left: ok 2",
      "dig: ok true",
      "dig air: ok false",
      "forward 3: error Obstructed moved=1",
      "tunnel: error Unbreakable Cannot break unbreakable block",
      "inspect: ok minecraft:bedrock",
      "cobblestone: ok 3",
      "place torch up: ok done",
      "inspect up: ok minecraft:torch",
      "place glass: error ItemNotFound minecraft:glass",
      "attack nothing: ok false",
      "attack zombie: ok true",
      "attack again: ok false",
      "attack with left: error NoTool",
      "back to the chest: ok done",
      "drop cobblestone: ok 3",
      "drop torches: ok 5",
      "drop coal: error InventoryFull",
      "suck: ok true",
      "list: ok 1:minecraft:coalx2,2:minecraft:cobblestonex2,3:minecraft:torchx2",
      "chest: ok minecraft:cobblestonex1,minecraft:torchx5",
      "where: ok 0,0,0 south fuel=152",
      "unlimited fuel: ok unlimited",
      "find #minecraft:logs: ok slot 2",
      "find #minecraft:planks: ok none",
      "compact: ok 2:3,5:64,9:6,12:1",
      "transfer: ok 2",
      "transfer onto dirt: error InventoryFull",
      "equip dirt: error NotAnUpgrade",
      "unequip: ok 1",
      "equip pickaxe: ok done",
      "equipped: ok minecraft:diamond_pickaxe none",
      "refuel stick: ok unlimited",
      "refuel dirt: error NotFuel",
      "up at the top: error WorldLimit moved=0 Too high to move",
      "calls: ok forward,forward,forward,turnRight,back,turnLeft",
    ]);
  });
});
