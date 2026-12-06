import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = join(import.meta.dirname, "..", "fixtures", "automata.ts");

const traceOf = (run: { readonly output: string }) => {
  const trace = run.output.split(/\r?\n/u);

  return (label: string) =>
    expect(trace.find((line) => line.startsWith(`${label}: `))?.slice(label.length + 2), run.output);
};

describe.skipIf(!(await hasJdk()))(
  "@cc-effect/advanced-peripherals turtle upgrades on a headless CC: Tweaked computer",
  () => {
    let code = "";

    beforeAll(() => {
      code = build({ entry: fixture }).code;
    });

    it("drives the compass, chunky and automata cores through typed handles", async () => {
      const run = await runOnCraftOS(code, {
        peripherals: "automata",
        tickMs: 5,
        seconds: 30,
        ready: "automata ready",
        until: "automata done",
      });

      const traced = traceOf(run);

      expect(run.ending, run.output).toBe("done");

      traced("facing").toBe("ok north");

      traced("chunky").toBe("ok front");

      traced("cores").toBe("ok bottom,back,right");

      traced("lookAtBlock").toBe("ok minecraft:stone minecraft:block/c:stones");

      traced("lookAtBlock up").toBe("ok none");

      traced("lookAtEntity").toBe("ok none");

      traced("dig").toBe("ok done");

      traced("dig again").toBe("error ApCooldown dig");

      traced("dig cooldown").toBe("ok true");

      traced("useOnBlock").toBe("ok true CONSUME");

      traced("place").toBe("error ApError COMPASS_NOT_EQUIPPED");

      traced("scanItems").toBe("ok minecraft:applex3#77");

      traced("collect").toBe("error ApError Nothing to take");

      traced("collectItem").toBe("ok done");

      traced("charge").toBe("ok 5");

      traced("fuel").toBe("ok 505");

      traced("rate 3").toBe("error ApError Too big fuel consumption rate");

      traced("configuration").toBe("ok 2 2 dig:1000/1");

      traced("feedSoul").toBe("error ApError Well, you should feed correct mechanical soul!");

      traced("savePoint").toBe("ok done");

      traced("points").toBe("ok home");

      traced("distanceTo home").toBe("ok 12");

      traced("warpCost nowhere").toBe("ok none");

      traced("warp home").toBe("ok done");

      traced("warp nowhere").toBe("error ApError Cannot find point to teleport");

      traced("warp cooldown").toBe("ok 0");

      traced("searchAnimals").toBe("ok Cow@1.5,-0.5 baby=false");

      traced("inspectAnimal").toBe("ok Cow 10 love=false");

      traced("useOnAnimal").toBe("ok true SUCCESS");

      traced("captured before").toBe("ok none");

      traced("release empty").toBe("error ApError No entity is stored");

      traced("capture").toBe("ok done");

      traced("capture again").toBe("error ApError Another entity already captured");

      traced("captured").toBe("ok Cow");

      traced("release").toBe("ok done");
    });
  },
);
