import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = join(import.meta.dirname, "..", "fixtures", "advanced.ts");

const ap08Fixture = join(import.meta.dirname, "..", "fixtures", "ap08.ts");

const steve = "00000000-0000-0000-0000-000000000001";

const alex = "00000000-0000-0000-0000-000000000002";

const traceOf = (run: { readonly output: string }) => {
  const trace = run.output.split(/\r?\n/u);

  return (label: string) =>
    expect(trace.find((line) => line.startsWith(`${label}: `))?.slice(label.length + 2), run.output);
};

describe.skipIf(!(await hasJdk()))(
  "@cc-effect/advanced-peripherals on a headless CC: Tweaked computer",
  () => {
    let code = "";

    let ap08 = "";

    beforeAll(() => {
      code = build({ entry: fixture }).code;

      ap08 = build({ entry: ap08Fixture }).code;
    });

    it("drives AP's peripherals through typed handles", async () => {
      const run = await runOnCraftOS(code, {
        peripherals: "ap",
        tickMs: 5,
        seconds: 30,
        ready: "ap ready",
        until: "ap done",
        events: [
          { at: 300, event: ["playerClick", "Steve", "right"] },
          { at: 300, event: ["playerClick", "Alex", "elsewhere"] },
          { at: 400, event: ["chat", "Steve", "hey", "uuid-1", true, "hey"] },
        ],
      });

      const traced = traceOf(run);
      const chat = run.output.split(/\r?\n/u).filter((line) => line.startsWith("[chat_box] "));

      expect(run.ending, run.output).toBe("done");

      traced("say").toBe("ok sent");

      traced("say again at once").toBe("error ApCooldown chatMessage");

      traced("say component").toBe("ok sent");

      traced("tell nobody").toBe("error ApError incorrect player name/uuid");

      traced("tell Steve").toBe("ok sent");

      traced("toast").toBe("ok sent");

      expect(chat).toStrictEqual([
        "[chat_box] sendMessage hello é|Bot|<>|&6|-1.0|true",
        `[chat_box] sendFormattedMessage [{"color":"gold","text":"Stock: "},{"bold":true,"text":"128 ${"\\"}u2713"}]||[]|`,
        "[chat_box] sendMessageToPlayer hi|Steve||[]||32.0|true",
        `[chat_box] sendFormattedToastToPlayer {"color":"green","text":"done"}|{"text":"Craft"}|Steve||[]|`,
      ]);

      traced("chat").toBe("ok Steve: hey hidden=true");

      traced("online").toBe("ok Steve,Alex");

      traced("inRange(5)").toBe("ok Steve");

      traced("player(Steve)").toBe("ok 10.5,-3.3 Steve 18/20");

      traced("player(Alex)").toBe("ok 10 details=false");

      traced("player(Ghost)").toBe("ok none");

      traced("isInRange(5, Ghost)").toBe("ok false");

      traced("isInRange(5)").toBe("ok true");

      traced("click").toBe("ok Steve");

      traced("biome").toBe("ok minecraft:plains");

      traced("light").toBe("ok 7/15/12");

      traced("weather").toBe("ok raining=false sunny=true");

      traced("moonPhase").toBe("ok 2");

      traced("canSleep(Ghost)").toBe("ok no: player_not_online");

      traced("scanEntities(4)").toBe("ok Zombie@2.5,-1.5 20hp");

      traced("scanEntities again").toBe("error ApCooldown scanEntities");

      traced("scanEntities(20)").toBe("error ApError Radius exceeds max value");

      traced("radiation").toBe("error PeripheralCallError No such method getRadiationRaw");

      traced("scan(8)").toBe("ok minecraft:iron_ore@1,-2,0[2],minecraft:stone@0,-1,0[0]");

      traced("scan(32)").toBe("error ApError Radius is exceed max value");

      traced("analyzeChunk").toBe("ok iron=12");

      traced("find(RsBridge)").toBe("error PeripheralNotFound");

      traced("me.items.list()").toBe("ok minecraft:iron_ingotx128*,minecraft:cobblestonex64");

      traced("me.items.list(#c:ingots)").toBe("ok Iron Ingot");

      traced("me.items.get(cobblestone)").toBe("ok 64 max=64");

      traced("me.items.get(dirt)").toBe("ok none");

      traced("me.fluids.list()").toBe("ok fluid:minecraft:waterx4000 typed");

      traced("me.chemicals.list()").toBe("error ApError ADDON_NOT_LOADED_APP_MEKANISTICS");

      traced("me.items.export(up)").toBe("ok 16");

      traced("me.items.export(nowhere)").toBe("error ApError INVENTORY_NOT_FOUND");

      traced("me.energy").toBe("ok 1600/8000 @12.5");

      traced("me.items.storage").toBe("ok 192/1000 (808)");

      traced("me.craftingCpus").toBe("ok Main CPU:65536");

      traced("me.items.isCraftable(iron)").toBe("ok true");

      traced("me.patterns").toBe("ok crafting:minecraft:iron_ingot<-minecraft:cobblestonex9");

      traced("me.pattern(output iron)").toBe("ok crafting");

      traced("me.pattern(output dirt)").toBe("ok none");

      traced("craft iron").toBe(
        "ok job 1 done=true 32/32; events CALCULATION_STARTED,CRAFTING_STARTED,JOB_DONE",
      );

      traced("craft diamond").toBe("ok failed MISSING_ITEMS: minecraft:diamondx3");

      traced("craft dirt").toBe("error ApError NOT_CRAFTABLE");

      traced("me.craftingJob(1)").toBe("ok #1");

      traced("me.craftingJob(99)").toBe("ok none");
    });

    it("drives Advanced Peripherals 0.8's Player Detector and ME Bridge", async () => {
      const run = await runOnCraftOS(ap08, {
        peripherals: "brain-ap08",
        tickMs: 5,
        seconds: 30,
        ready: "ap08 ready",
        until: "ap08 done",
        events: [
          { at: 50, event: ["playerClick", "elsewhere", alex, "Alex"] },
          { at: 50, event: ["playerClick", "back", steve, "Steve"] },
          { at: 50, event: ["playerJoin", alex, "Alex", "minecraft:overworld"] },
        ],
      });

      const traced = traceOf(run);

      expect(run.ending, run.output).toBe("done");

      traced("player(Steve)").toBe("ok 10.6,-3.2 Steve 18/20");

      traced("player(Alex)").toBe("ok 11 details=false");

      traced("player(Ghost)").toBe("ok none");

      traced("items.get(iron)").toBe("ok 890 tags=c:ingots,c:ingots/iron fingerprint=true");

      traced("items.get(bedrock)").toBe("ok none");

      traced("items.storage").toBe("ok 2000000");

      traced("items.export(right)").toBe("ok 16");

      traced("items.export(nowhere)").toBe("error ApError INVENTORY_NOT_FOUND");

      traced("craft torch").toBe("ok #1");

      traced("craftingTasks").toBe("ok none,1");

      traced("click").toBe("ok Steve");

      traced("join").toBe(`ok Alex ${alex} minecraft:overworld`);
    });
  },
);
