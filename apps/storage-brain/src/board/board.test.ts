import { describe, expect, it } from "@effect/vitest";
import { compose, initialView } from "./compose.ts";
import type { Line } from "./segments.ts";
import type { Report } from "./report.ts";
import type { Entry, Snapshot } from "../domain/inventory.ts";

const entry = (id: string, name: string, count: number): Entry => ({ id, name, count, craftable: false });

const snapshot = (bridge: "me" | "rs"): Snapshot => ({
  at: 0,
  bridge,
  online: true,
  lists: {
    item: [entry("minecraft:dirt", "Dirt", 14_000), entry("minecraft:stone", "Stone", 3104)],
    fluid: [entry("minecraft:water", "Water", 64_000)],
    chemical: undefined,
  },
  usage: {
    item: { used: 64, total: 100 },
    fluid: { used: 30, total: 100 },
    chemical: undefined,
  },
  energy: bridge === "me" ? { stored: 1600, capacity: 8000, usage: 43 } : undefined,
  cpus: bridge === "me" ? { busy: 1, total: 4 } : undefined,
  tasks: [],
});

const report = (bridge: "me" | "rs", overrides: Partial<Report> = {}): Report => ({
  now: 0,
  clock: "06:00",
  snapshot: snapshot(bridge),
  problem: undefined,
  rates: new Map(),
  rules: [
    {
      rule: {
        kind: "item",
        id: "minecraft:dirt",
        goal: undefined,
        limit: 10_000,
        batch: undefined,
        paused: false,
      },
      name: "Dirt",
      count: 14_000,
      status: { _tag: "Over", excess: 4000 },
    },
  ],
  jobs: [{ kind: "item", id: "minecraft:piston", name: "Piston", amount: 64, progress: 0.5, by: undefined }],
  recent: [],
  log: [{ at: 0, text: "dumped Dirt x1,728", tone: "white" }],
  automation: true,
  pairing: undefined,
  shown: { kind: undefined, filter: "", seq: 0 },
  ...overrides,
});

const width = (line: Line) =>
  line.reduce((total, segment) => total + (segment._tag === "Bar" ? segment.width : segment.text.length), 0);

const text = (lines: ReadonlyArray<Line>) =>
  lines
    .map((line) =>
      line.map((segment) => (segment._tag === "Bar" ? "#".repeat(segment.width) : segment.text)).join(""),
    )
    .join("\n");

describe("the board", () => {
  it.each([
    [164, 80],
    [100, 30],
    [39, 20],
    [29, 12],
  ])("fills a %ix%i screen exactly, every line its full width", (columns, rows) => {
    for (const bridge of ["me", "rs"] as const) {
      const lines = compose(report(bridge), initialView, columns, rows);

      expect(lines.length).toBeLessThanOrEqual(rows);
      expect(lines.map(width)).toStrictEqual(lines.map(() => columns));
    }
  });

  it("puts storage, crafting and rules side by side on a wide monitor", () => {
    const board = text(compose(report("me"), initialView, 164, 40));

    expect(board).toContain(" STORAGE BRAIN ");
    expect(board).toContain("CPUs 1/4");
    expect(board).toContain("CRAFTING");
    expect(board).toContain("Piston");
    expect(board).toMatch(/OVER +Dirt/u);
    expect(board).toContain("dumped Dirt x1,728");
  });

  it("shows one section at a time on a small monitor, with tabs", () => {
    const board = text(compose(report("rs"), initialView, 39, 20));

    expect(board).toContain(" Storage   Crafting   Rules");
    expect(board).not.toContain("CPUs");
    expect(board).toContain("Dirt");
  });

  it("shows a pairing code and a problem above the panels", () => {
    const board = text(
      compose(
        report("me", {
          problem: "No ME Bridge or RS Bridge found",
          pairing: { code: "123456", role: "owner", expiresAt: 90_000 },
        }),
        initialView,
        39,
        20,
      ),
    );

    expect(board).toContain(" ! No ME Bridge or RS Bridge found");
    expect(board).toContain(" !admin claim 123456  1:30");
  });
});
