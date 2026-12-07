import { describe, expect, it } from "@effect/vitest";
import { entries, helpFor } from "./help.ts";
import { parse } from "./parse.ts";
import { roleFor } from "./syntax.ts";
import type { Command } from "./syntax.ts";

const command = (message: string): Command => {
  const parsed = parse(message);

  if (parsed._tag !== "Command") {
    throw new Error(`${message} → ${parsed._tag === "Invalid" ? parsed.message : "not a command"}`);
  }

  return parsed.command;
};

const invalid = (message: string) => {
  const parsed = parse(message);

  return parsed._tag === "Invalid" ? parsed.message : `parsed: ${parsed._tag}`;
};

describe("parse", () => {
  it("reads the rule from the plan", () => {
    expect(command("!item set minecraft:stone limit 10000 goal 5000")).toStrictEqual({
      _tag: "Set",
      kind: "item",
      token: "minecraft:stone",
      changes: [
        { field: "limit", value: 10_000 },
        { field: "goal", value: 5000 },
      ],
    });
  });

  it("reads amounts per kind, and clears with off", () => {
    expect(command("!fluid set water goal 64 batch 16b")).toStrictEqual({
      _tag: "Set",
      kind: "fluid",
      token: "water",
      changes: [
        { field: "goal", value: 64_000 },
        { field: "batch", value: 16_000 },
      ],
    });

    expect(command("!ITEM SET Stone Goal OFF")).toStrictEqual({
      _tag: "Set",
      kind: "item",
      token: "stone",
      changes: [{ field: "goal", value: undefined }],
    });
  });

  it("explains a bad set", () => {
    expect(invalid("!item set stone")).toBe("Usage: !<kind> set <id> [goal N] [limit N] [batch N]");

    expect(invalid("!item set stone goal")).toBe(
      "'goal' needs an amount. Usage: !<kind> set <id> [goal N] [limit N] [batch N]",
    );

    expect(invalid("!item set stone goal lots")).toBe(
      "'lots' isn't an amount. Usage: !<kind> set <id> [goal N] [limit N] [batch N]",
    );

    expect(invalid("!item set stone most 5")).toBe(
      "'most' isn't goal, limit or batch. Usage: !<kind> set <id> [goal N] [limit N] [batch N]",
    );
  });

  it("reads the other resource verbs", () => {
    expect(command("!item unset stone limit")).toStrictEqual({
      _tag: "Unset",
      kind: "item",
      token: "stone",
      field: "limit",
    });

    expect(command("!item clear stone")).toStrictEqual({
      _tag: "Unset",
      kind: "item",
      token: "stone",
      field: undefined,
    });

    expect(command("!item pause stone")).toStrictEqual({
      _tag: "Pause",
      kind: "item",
      token: "stone",
      paused: true,
    });

    expect(command("!chem resume hydrogen")).toStrictEqual({
      _tag: "Pause",
      kind: "chemical",
      token: "hydrogen",
      paused: false,
    });

    expect(command("!fluids info lava")).toStrictEqual({ _tag: "Info", kind: "fluid", token: "lava" });

    expect(command("!item craft torch 2st")).toStrictEqual({
      _tag: "Craft",
      kind: "item",
      token: "torch",
      amount: 128,
    });

    expect(command("!item dump dirt all")).toStrictEqual({
      _tag: "Dump",
      kind: "item",
      token: "dirt",
      amount: "all",
    });

    expect(command("!item find iron ingot")).toStrictEqual({
      _tag: "Find",
      kind: "item",
      text: "iron ingot",
    });
  });

  it("takes item shorthands", () => {
    expect(command("!craft glass 1k")).toStrictEqual({
      _tag: "Craft",
      kind: "item",
      token: "glass",
      amount: 1000,
    });

    expect(command("!find log")).toStrictEqual({ _tag: "Find", kind: "item", text: "log" });
    expect(command("!cancel torch")).toStrictEqual({ _tag: "Cancel", kind: "item", token: "torch" });
  });

  it("reads system commands", () => {
    expect(command("!")).toStrictEqual({ _tag: "Help", topic: undefined });
    expect(command("!help set")).toStrictEqual({ _tag: "Help", topic: "set" });
    expect(command("!rules 2")).toStrictEqual({ _tag: "Rules", page: 2 });
    expect(command("!status")).toStrictEqual({ _tag: "Status" });
    expect(command("!pause")).toStrictEqual({ _tag: "Automation", on: false });
    expect(command("!resume")).toStrictEqual({ _tag: "Automation", on: true });
    expect(command("!show fluids")).toStrictEqual({ _tag: "Show", kind: "fluid", filter: "" });
    expect(command("!show iron ore")).toStrictEqual({ _tag: "Show", kind: undefined, filter: "iron ore" });
    expect(command("!show clear")).toStrictEqual({ _tag: "Show", kind: undefined, filter: "" });
    expect(command("!admin claim 482913")).toStrictEqual({ _tag: "AdminClaim", code: "482913" });
    expect(command("!admin add Alex")).toStrictEqual({ _tag: "AdminAdd", player: "alex" });
    expect(command("!admin")).toStrictEqual({ _tag: "AdminList" });
    expect(command("!config")).toStrictEqual({ _tag: "ConfigShow" });
    expect(command("!config range off")).toStrictEqual({ _tag: "ConfigSet", key: "range", value: "off" });
    expect(command("!update")).toStrictEqual({ _tag: "Update" });
  });

  it("ignores chat that isn't a command, and a leading $", () => {
    expect(parse("hello !status")._tag).toBe("NotCommand");
    expect(parse("!!!")._tag).toBe("NotCommand");
    expect(command("$!status")).toStrictEqual({ _tag: "Status" });
    expect(invalid("!frobnicate")).toBe("Unknown command !frobnicate. Try !help.");
    expect(invalid("!pause stone")).toBe("To pause one rule, use !item pause <id>. Usage: !pause | !resume");
  });

  it("gives every command a role", () => {
    expect(roleFor(command("!status"))).toBe("anyone");
    expect(roleFor(command("!item set stone goal 1"))).toBe("admin");
    expect(roleFor(command("!admin add alex"))).toBe("owner");
  });

  it("has help for every topic", () => {
    for (const entry of entries) {
      expect(helpFor(entry.topic)).toBe(entry);
    }

    expect(helpFor("!resume")?.topic).toBe("pause");
  });
});
