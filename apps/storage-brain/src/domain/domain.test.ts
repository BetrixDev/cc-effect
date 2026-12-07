import { describe, expect, it } from "@effect/vitest";
import { formatAmount, formatCount, parseAmount } from "./amount.ts";
import { nameFromId, resolve } from "./ids.ts";
import { arrange } from "./inventory.ts";
import type { Entry } from "./inventory.ts";
import { conflict, decide } from "./rules.ts";
import { backoff, bySeverity } from "./status.ts";
import type { Rule, Situation } from "./rules.ts";
import type { Status } from "./status.ts";

const ids = (list: ReadonlyArray<Entry>) => list.map((entry) => entry.id);

describe("amounts", () => {
  it("reads item amounts with suffixes", () => {
    expect(parseAmount("500", "item")).toBe(500);
    expect(parseAmount("10k", "item")).toBe(10_000);
    expect(parseAmount("1.5m", "item")).toBe(1_500_000);
    expect(parseAmount("2st", "item")).toBe(128);
    expect(parseAmount("10,000", "item")).toBe(10_000);
    expect(parseAmount("1_000", "item")).toBe(1000);
  });

  it("reads fluids in buckets", () => {
    expect(parseAmount("64", "fluid")).toBe(64_000);
    expect(parseAmount("64B", "fluid")).toBe(64_000);
    expect(parseAmount("2kb", "fluid")).toBe(2_000_000);
    expect(parseAmount("500mb", "chemical")).toBe(500);
  });

  it("refuses what isn't an amount", () => {
    for (const text of ["", "abc", "1.2.3", "5x", ".5", "5.", "-3", "2st"]) {
      expect(parseAmount(text, text === "2st" ? "fluid" : "item")).toBeUndefined();
    }
  });

  it("formats counts in at most 6 characters", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(3104)).toBe("3,104");
    expect(formatCount(14_000)).toBe("14.0k");
    expect(formatCount(140_000)).toBe("140k");
    expect(formatCount(1_204_332)).toBe("1.20M");
    expect(formatCount(3_500_000_000)).toBe("3.50G");
    expect(formatCount(-2500)).toBe("-2,500");
  });

  it("formats fluids as buckets", () => {
    expect(formatAmount(250, "fluid")).toBe("250mB");
    expect(formatAmount(2500, "fluid")).toBe("2.5B");
    expect(formatAmount(64_000, "fluid")).toBe("64B");
    expect(formatAmount(12_000_000, "fluid")).toBe("12.0kB");
    expect(formatAmount(12_000, "item")).toBe("12.0k");
  });
});

describe("ids", () => {
  const known = [
    { id: "minecraft:iron_ingot", name: "Iron Ingot" },
    { id: "ae2:silicon", name: "Silicon" },
    { id: "minecraft:stone", name: "Stone" },
    { id: "create:stone", name: "Create Stone" },
    { id: "minecraft:stone_bricks", name: "Stone Bricks" },
  ];

  it("takes full ids as they are", () => {
    expect(resolve("AE2:Silicon", known)).toStrictEqual({ _tag: "Found", id: "ae2:silicon", known: true });
    expect(resolve("mod:thing", known)).toStrictEqual({ _tag: "Found", id: "mod:thing", known: false });
  });

  it("finds bare ids and names", () => {
    expect(resolve("silicon", known)).toStrictEqual({ _tag: "Found", id: "ae2:silicon", known: true });

    expect(resolve("iron_ingot", known)).toStrictEqual({
      _tag: "Found",
      id: "minecraft:iron_ingot",
      known: true,
    });

    expect(resolve("stone", known)).toStrictEqual({ _tag: "Found", id: "minecraft:stone", known: true });
  });

  it("asks when a bare id is ambiguous or unknown", () => {
    const both = [
      { id: "a:gear", name: "Gear" },
      { id: "b:gear", name: "Gear" },
    ];

    expect(resolve("gear", both)).toStrictEqual({ _tag: "Ambiguous", ids: ["a:gear", "b:gear"] });
    expect(resolve("ingot", known)).toStrictEqual({ _tag: "Unknown", suggestions: ["minecraft:iron_ingot"] });
    expect(resolve("cake", known)).toStrictEqual({ _tag: "Found", id: "minecraft:cake", known: false });
  });

  it("names ids", () => {
    expect(nameFromId("minecraft:iron_ingot")).toBe("Iron Ingot");
  });
});

describe("arrange", () => {
  const entries: ReadonlyArray<Entry> = [
    { id: "minecraft:stone", name: "Stone", count: 300, craftable: true },
    { id: "minecraft:dirt", name: "Dirt", count: 900, craftable: false },
    { id: "ae2:silicon", name: "Silicon", count: 300, craftable: false },
    { id: "minecraft:torch", name: "Torch", count: 0, craftable: true },
  ];

  it("sorts by count, then name", () => {
    expect(ids(arrange(entries, { key: "count", descending: true, filter: "" }))).toStrictEqual([
      "minecraft:dirt",
      "minecraft:stone",
      "ae2:silicon",
    ]);
  });

  it("sorts by name and id, either way", () => {
    expect(ids(arrange(entries, { key: "name", descending: false, filter: "" }))).toStrictEqual([
      "minecraft:dirt",
      "ae2:silicon",
      "minecraft:stone",
    ]);

    expect(ids(arrange(entries, { key: "id", descending: true, filter: "" }))).toStrictEqual([
      "minecraft:stone",
      "minecraft:dirt",
      "ae2:silicon",
    ]);
  });

  it("filters by id or name, keeping empty craftables", () => {
    expect(ids(arrange(entries, { key: "name", descending: false, filter: "TO" }))).toStrictEqual([
      "minecraft:stone",
      "minecraft:torch",
    ]);
  });
});

describe("rules", () => {
  const rule: Rule = {
    kind: "item",
    id: "minecraft:stone",
    goal: 5000,
    limit: 10_000,
    batch: undefined,
    paused: false,
  };

  const situation: Situation = {
    count: 3000,
    craftable: true,
    crafting: undefined,
    retryAt: undefined,
    lastFailure: undefined,
    dumpBlocked: undefined,
    now: 1000,
    automation: true,
  };

  it("crafts the shortfall, at most a batch", () => {
    expect(decide(rule, situation).action).toStrictEqual({ _tag: "Craft", amount: 2000 });
    expect(decide({ ...rule, batch: 500 }, situation).action).toStrictEqual({ _tag: "Craft", amount: 500 });
  });

  it("waits for a running craft", () => {
    const crafting = { amount: 2000, progress: 0.5 };

    expect(decide(rule, { ...situation, crafting })).toStrictEqual({
      status: { _tag: "Crafting", amount: 2000, progress: 0.5 },
      action: { _tag: "None" },
    });
  });

  it("is low without a pattern, or until the retry time", () => {
    expect(decide(rule, { ...situation, craftable: false }).status).toStrictEqual({
      _tag: "Low",
      reason: "no pattern",
    });

    const failed = { ...situation, retryAt: 5000, lastFailure: "missing Quartz x8" };

    expect(decide(rule, failed)).toStrictEqual({
      status: { _tag: "Low", reason: "missing Quartz x8" },
      action: { _tag: "None" },
    });

    expect(decide(rule, { ...failed, now: 5000 }).action._tag).toBe("Craft");
  });

  it("dumps down to the limit, and says when the dump is full", () => {
    expect(decide(rule, { ...situation, count: 14_000 })).toStrictEqual({
      status: { _tag: "Over", excess: 4000 },
      action: { _tag: "Dump", amount: 4000 },
    });

    expect(decide(rule, { ...situation, count: 14_000, dumpBlocked: "dump full" }).status).toStrictEqual({
      _tag: "Blocked",
      excess: 4000,
      reason: "dump full",
    });
  });

  it("is ok between goal and limit, and with only a limit", () => {
    expect(decide(rule, { ...situation, count: 7000 }).status._tag).toBe("Ok");
    expect(decide({ ...rule, goal: undefined }, { ...situation, count: 10 }).status._tag).toBe("Ok");
  });

  it("does nothing while paused", () => {
    expect(decide({ ...rule, paused: true }, situation).action._tag).toBe("None");
    expect(decide(rule, { ...situation, automation: false, count: 99_999 }).status._tag).toBe("Paused");
  });

  it("backs off longer after each failure", () => {
    expect([1, 2, 3, 4, 9].map(backoff)).toStrictEqual([30_000, 60_000, 120_000, 300_000, 300_000]);
  });

  it("orders statuses by urgency and checks goal against limit", () => {
    const statuses: ReadonlyArray<Status> = [
      { _tag: "Ok" },
      { _tag: "Paused" },
      { _tag: "Low", reason: "" },
      { _tag: "Over", excess: 1 },
    ];

    expect(statuses.toSorted(bySeverity).map((status) => status._tag)).toStrictEqual([
      "Low",
      "Over",
      "Ok",
      "Paused",
    ]);

    expect(conflict(10, 5)).toBe("the goal (10) is above the limit (5)");
    expect(conflict(5, 10)).toBeUndefined();
  });
});
