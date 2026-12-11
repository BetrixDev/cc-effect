import * as Option from "effect/Option";
import { describe, expect, it } from "@effect/vitest";
import { defaultConfig } from "./settings.ts";
import { ago, screenOf } from "./screen.ts";

const [playTime] = defaultConfig.boards;

const entry = (rank: number, name: string, value: number, online = false) => ({
  rank,
  name,
  uuid: Option.some(name),
  value,
  online,
});

const leaderboard = {
  entries: [
    entry(1, "Alex", 144_000, true),
    entry(2, "Steve", 72_000),
    entry(3, "Herobrine", 20),
    entry(4, "Bob", 1),
  ],
  total: 4,
  updatedAt: 1000,
};

describe("a board's screen", () => {
  it("formats values, colours the podium and says when it was read", () => {
    if (playTime === undefined) {
      throw new Error("no default board");
    }

    const screen = screenOf({
      board: playTime,
      result: { _tag: "Loaded", leaderboard },
      index: 0,
      count: 5,
      rows: 3,
      now: 13_000,
      members: undefined,
    });

    expect(screen.position).toBe("1/5");

    expect(screen.rows.map((row) => `${row.rank} ${row.name} ${row.value} ${row.tone}`)).toStrictEqual([
      "1. Alex 2h 0m yellow",
      "2. Steve 1h 0m lightGrey",
      "3. Herobrine 1s orange",
    ]);

    expect(screen.footer).toBe("updated 12s ago");
  });

  it("lists only the claim's members in team-only mode", () => {
    if (playTime === undefined) {
      throw new Error("no default board");
    }

    const screen = screenOf({
      board: playTime,
      result: { _tag: "Loaded", leaderboard },
      index: 0,
      count: 1,
      rows: 10,
      now: 1000,
      members: ["steve", "BOB"],
    });

    expect(screen.rows.map((row) => row.name)).toStrictEqual(["Steve", "Bob"]);

    expect(screen.footer).toBe("updated just now - team only");
  });

  it("shows why a board is empty", () => {
    if (playTime === undefined) {
      throw new Error("no default board");
    }

    const base = { board: playTime, index: 1, count: 2, rows: 10, now: 0, members: undefined };

    expect(screenOf({ ...base, result: undefined }).note).toBe("Loading...");

    expect(screenOf({ ...base, result: { _tag: "Failed", message: "No objective 'x'." } }).note).toBe(
      "No objective 'x'.",
    );

    expect(
      screenOf({ ...base, result: { _tag: "Loaded", leaderboard: { ...leaderboard, entries: [] } } }).note,
    ).toBe("Nobody yet.");

    expect(ago(3_700_000)).toBe("1h ago");
  });
});
