import { describe, expect, it } from "@effect/vitest";
import { runCommand, titleOf } from "./commands.ts";
import { defaultConfig } from "./settings.ts";

describe("leaderboard commands", () => {
  it("adds stat boards with a title made from the stat", () => {
    const outcome = runCommand(defaultConfig, ["add", "stat", "mined", "ancient_debris"]);

    expect(outcome.config?.boards.at(-1)).toStrictEqual({
      _tag: "Stat",
      title: "Ancient debris mined",
      stat: { type: "minecraft:mined", id: "minecraft:ancient_debris" },
    });
  });

  it("adds score boards, titled or not", () => {
    expect(
      runCommand(defaultConfig, ["add", "score", "kills", "PvP", "kills"]).config?.boards.at(-1),
    ).toStrictEqual({
      _tag: "Score",
      title: "PvP kills",
      objective: "kills",
    });

    expect(runCommand(defaultConfig, ["add", "score", "kills"]).config?.boards.at(-1)?.title).toBe("kills");
  });

  it("removes boards by number, but never the last one", () => {
    expect(runCommand(defaultConfig, ["remove", "2"]).config?.boards.map((b) => b.title)).toStrictEqual([
      "Play time",
      "Mobs killed",
      "Diamond ore mined",
      "Distance walked",
    ]);

    expect(runCommand(defaultConfig, ["remove", "9"]).config).toBeUndefined();

    const one = { ...defaultConfig, boards: defaultConfig.boards.slice(0, 1) };

    expect(runCommand(one, ["remove", "1"]).config).toBeUndefined();
  });

  it("sets numbers in range, the monitor and team-only mode", () => {
    expect(runCommand(defaultConfig, ["set", "rows", "5"]).config?.rows).toBe(5);

    expect(runCommand(defaultConfig, ["set", "rows", "500"]).config).toBeUndefined();

    expect(runCommand(defaultConfig, ["set", "monitor", "monitor_3"]).config?.monitor).toBe("monitor_3");

    expect(runCommand(defaultConfig, ["set", "members", "on"]).config?.membersOnly).toBe(true);
  });

  it("titles stats in plain words", () => {
    expect(titleOf("minecraft:custom", "minecraft:walk_one_cm")).toBe("Walk");

    expect(titleOf("minecraft:killed_by", "minecraft:creeper")).toBe("Deaths by creeper");

    expect(titleOf("minecraft:crafted", "minecraft:torch")).toBe("Torch crafted");
  });

  it("prints help for anything else", () => {
    expect(runCommand(defaultConfig, ["help"]).lines[0]).toContain("run the board");
  });
});
