import { join } from "node:path";
import { beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const fixture = join(import.meta.dirname, "..", "fixtures", "peripherals.ts");

const traceOf = (run: { readonly output: string }) => {
  const trace = run.output.split(/\r?\n/u);

  return (label: string) =>
    expect(trace.find((line) => line.startsWith(`${label}: `))?.slice(label.length + 2), run.output);
};

describe.skipIf(!(await hasJdk()))("@cc-effect/peripherals on a headless CC: Tweaked computer", () => {
  let code = "";

  beforeAll(() => {
    code = build({ entry: fixture }).code;
  });

  it("drives the Stats Reader and Claim Link through typed handles", async () => {
    const run = await runOnCraftOS(code, {
      peripherals: "cceffect",
      tickMs: 5,
      seconds: 30,
      ready: "peripherals ready",
      until: "peripherals done",
      events: [
        { at: 100, event: ["player_stats_updated", "left", 1_765_000_060_000] },
        { at: 100, event: ["claim_chat", "elsewhere", "Mallory", "uuid-m", "not this one"] },
        {
          at: 150,
          event: ["claim_chat", "right", "Steve", "00000000-0000-0000-0000-000000000001", "hi base"],
        },
        { at: 200, event: ["claim_changed", "right", false] },
      ],
    });

    const traced = traceOf(run);

    expect(run.ending, run.output).toBe("done");

    traced("players").toBe("ok Alex,Herobrine,Steve*");

    traced("stat(Steve, playTime)").toBe("ok 72000");

    traced("stat(alex, mined diamond_ore)").toBe("ok 30");

    traced("stat(Steve, jumps)").toBe("ok 0");

    traced("stat(Bob)").toBe("error UnknownPlayer");

    traced("stat(Steve, bogus type)").toBe("error UnknownStatType");

    traced("stats(Alex)").toBe("ok 2");

    traced("statTypes").toBe("ok minecraft:custom,minecraft:mined");

    traced("statIds(mined)").toBe("ok minecraft:deepslate_diamond_ore,minecraft:diamond_ore");

    traced("leaderboard(playTime)").toBe("ok 2 1.Alex=144000,2.Steve=72000*");

    traced("leaderboard(deaths)").toBe("ok 3 1.Herobrine=9,2.Alex=3,2.Steve=3*");

    traced("leaderboard(deaths, page 2)").toBe("ok 3 2.Alex=3");

    traced("updatedAt").toBe("ok 1765000000000");

    traced("objectives").toBe("ok kills:Kills");

    traced("scoreLeaderboard(kills)").toBe("ok 3 1.Alex=7,2.Steve=5*,3.#global=0?");

    traced("scoreLeaderboard(nope)").toBe("error UnknownObjective");

    traced("format playTime").toBe("ok 2h 0m");

    traced("format walked").toBe("ok 5.1 km");

    traced("format mined").toBe("ok 1,234,567");

    traced("provider").toBe("ok ftbchunks");

    traced("claim").toBe(`ok Steve's Base 5635925 party=true forced=false`);

    traced("members").toBe("ok Steve:owner,Alex:ally");

    traced("isTrusted(Alex)").toBe("ok true");

    traced("isTrusted(Herobrine)").toBe("ok false");

    traced("isTrusted(Bob)").toBe("error UnknownPlayer");

    traced("update").toBe("ok 1765000060000");

    traced("chat").toBe("ok Steve: hi base");

    traced("change").toBe("ok claimed=false");
  });
});
