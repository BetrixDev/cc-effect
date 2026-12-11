import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const steve = "00000000-0000-0000-0000-000000000001";
const alex = "00000000-0000-0000-0000-000000000002";

const say = (at: number, player: "Steve" | "Alex", message: string) => ({
  at,
  event: ["claim_chat", "bottom", player, player === "Steve" ? steve : alex, message] as const,
});

const sayUntrusted = (at: number, message: string) => ({
  at,
  event: ["chat", "Herobrine", message, "00000000-0000-0000-0000-000000000003", false] as const,
});

const sayOnAp08 = (at: number, player: "Steve" | "Alex", message: string) => ({
  at,
  event: ["chat", player === "Steve" ? steve : alex, player, message, false, message] as const,
});

const chatLines = (output: string) =>
  output
    .split(/\r?\n/u)
    .filter((line) => line.startsWith("[chat_box] "))
    .join("\n");

const screen = (lines: ReadonlyArray<string> | undefined) => (lines ?? []).join("\n");

describe.skipIf(!(await hasJdk()))("Storage Brain on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code;
  });

  it("keeps stock between goals and limits set from chat, on an ME network", async () => {
    const commands = [
      "!item set minecraft:stone limit 10000 goal 5000",
      "!item set dirt limit 10k",
      "!item set glass goal 100 limit 7000",
      "!fluid set water goal 100",
      "!craft torch 2st",
      "!item set logic_processor goal 64",
    ];

    const run = await runOnCraftOS(code, {
      peripherals: "brain",
      monitorSize: [82, 40],
      files: { "brain/config": "{ interval = 1 }" },
      tickMs: 5,
      seconds: 30,
      ready: "Cobblestone",
      until: "missing Quartz x8",
      events: commands.map((message, index) => say(300 + index * 1100, "Steve", message)),
    });

    const chat = chatLines(run.output);
    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");

    expect(chat).toContain("Stone: goal 5,000, limit 10.0k (now 3,104).");
    expect(chat).toContain("Dirt: limit 10.0k (now 14.0k).");
    expect(chat).toContain("Glass: goal 100, limit 7,000 (now 6,200).");
    expect(chat).toContain("Water: goal 100B (now 64B).");
    expect(chat).toContain("(There's no pattern for it, so it will show LOW below its goal.)");
    expect(chat).toContain("Crafting Torch x128.");
    expect(chat).toContain("Logic Processor: goal 64 (now 12).");

    expect(run.output).toContain("crafting Stone x1,896 for its goal");
    expect(run.output).toContain("crafted Stone x1,896");
    expect(run.output).toContain("dumped Dirt x1,728");
    expect(run.output).toContain("can't dump Dirt: dump inventory full");
    expect(run.output).toContain("crafted Torch x128");

    expect(monitor).toContain(" STORAGE BRAIN ");
    expect(monitor).toContain(" AUTO ");
    expect(monitor).toMatch(/CPUs \d\/4/u);
    expect(monitor).toContain(" Cobblestone");
    expect(monitor).toContain("1.20M");
    expect(monitor).toContain("OVER! Dirt");
    expect(monitor).toContain("dump inventory full: 2,272 over");
    expect(monitor).toContain(" LOW  Logic Processor");
    expect(monitor).toContain(" LOW  Water");
    expect(monitor).toContain("no pattern");
    expect(monitor).toContain(" OK   Stone");
    expect(monitor).toMatch(/Piston +x64/u);
  });

  it("answers chat commands from players the claim trusts, and nobody else", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "brain",
      files: {
        "brain/rules": `{ { kind = "item", id = "minecraft:stone", goal = 3000, limit = 10000 } }`,
      },
      tickMs: 5,
      seconds: 30,
      ready: "Cobblestone",
      until: "Unknown command !frobnicate",
      events: [
        sayUntrusted(300, "!item set stone goal 1"),
        say(1400, "Steve", "!item set stone goal 20000"),
        say(2500, "Steve", "!find ingot"),
        say(3600, "Steve", "!status"),
        say(4700, "Steve", "!item info stone"),
        say(5800, "Steve", "!help set"),
        say(6900, "Steve", "!item set stone goal off"),
        say(8000, "Steve", "!config range 32"),
        say(9100, "Steve", "!config range off"),
        say(10_200, "Steve", "!config"),
        say(11_300, "Steve", "!frobnicate"),
      ],
    });

    const chat = chatLines(run.output);

    expect(run.ending, run.output).toBe("done");
    expect(run.output).toContain("Listening to players trusted by Steve's Base");
    expect(chat).not.toContain("Herobrine");
    expect(chat).toContain("Not saved: the goal (20000) is above the limit (10000).");
    expect(chat).toContain("890  Iron Ingot (minecraft:iron_ingot) *");
    expect(chat).toContain("ME network online. Automation on.");
    expect(chat).toContain("Rules: 1 (1 ok, 0 crafting, 0 low, 0 over).");
    expect(chat).toContain("Stone (minecraft:stone)");
    expect(chat).toContain("Rule: goal 3,000, limit 10.0k. Status: OK.");
    expect(chat).toContain("!<kind> set <id> [goal N] [limit N] [batch N]");
    expect(chat).toContain("Stone: limit 10.0k (now 3,104).");
    expect(chat).toContain("Saved: range = 32.");
    expect(chat).toContain("range: off");
  });

  it("keeps stock on Advanced Peripherals 0.8", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "brain-ap08",
      monitorSize: [82, 40],
      files: { "brain/config": "{ interval = 1 }" },
      tickMs: 5,
      seconds: 30,
      ready: "Cobblestone",
      until: "crafted Stone",
      events: [
        sayOnAp08(300, "Alex", "!item set stone goal 1"),
        say(1400, "Steve", "!item set dirt limit 10k"),
        say(2500, "Steve", "!item set stone goal 5000"),
      ],
    });

    const chat = chatLines(run.output);
    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");
    expect(chat).not.toMatch(/\|Alex\|Brain/u);
    expect(chat).toMatch(/sendFormattedMessage .*Stone: goal 5,000 \(now 3,104\)\..*\|Steve\|Brain/u);
    expect(run.output).toContain("crafting Stone x1,896 for its goal");
    expect(run.output).toContain("crafted Stone x1,896");
    expect(run.output).toContain("dumped Dirt x1,728");
    expect(monitor).toMatch(/Items .+ 6\d%/u);
  });

  it("reads saved rules on an RS network", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "brain-rs",
      monitorSize: [39, 20],
      files: {
        "brain/rules": `{ { kind = "item", id = "minecraft:glass", goal = 100, limit = 7000 } }`,
        "brain/config": `{ textScale = 1 }`,
      },
      tickMs: 5,
      seconds: 40,
      ready: "Cobblestone",
      until: "There are no admins",
      events: [say(2000, "Alex", "!rules"), say(3500, "Alex", "!admin claim 000000")],
    });

    const chat = chatLines(run.output);
    const monitor = screen(run.monitor);

    expect(run.ending, run.output).toBe("done");
    expect(monitor).not.toContain("!admin");
    expect(monitor).toContain(" Storage   Crafting   Rules");
    expect(monitor).toContain("Chemicals");
    expect(chat).toContain("Glass: 6,200, goal 100, limit 7,000 - OK");
  });
});
