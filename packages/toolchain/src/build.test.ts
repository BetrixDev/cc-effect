import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { build } from "./build.ts";
import { CompileFailed } from "./diagnostics.ts";
import { emulate } from "./emulate.ts";
import type { ScheduledEvent } from "./emulate.ts";

const fixtures = join(import.meta.dirname, "..", "fixtures");

const ESC = String.fromCodePoint(27);

const plain = (line: string) =>
  line
    .split(ESC)
    .map((part) => part.replace(/^\[\d+m/u, ""))
    .join("");

const run = async (fixture: string, events: ReadonlyArray<ScheduledEvent> = []) => {
  const built = build({ entry: join(fixtures, `${fixture}.ts`) });

  const { output } = await emulate(built.code, { events });

  return { built, output: output.map(plain) };
};

const screenLines = (output: ReadonlyArray<string>, screen: string) => {
  const start = output.findIndex((line) => line.startsWith(`+-- ${screen} `));
  const end = output.findIndex((line, i) => i > start && /^\+-+\+$/u.test(line));

  return start === -1 ? [] : output.slice(start + 1, end).map((line) => line.slice(1, -1).trimEnd());
};

describe("build", () => {
  it("runs real effect: layers, fibers, interruption, Stream, Schema, Schedule", async () => {
    const { output } = await run("scorecard");

    const results = output.filter((line) => /^(?:PASS|FAIL)\t/u.test(line));

    expect(results.filter((line) => line.startsWith("FAIL"))).toStrictEqual([]);
    expect(results).toHaveLength(15);
    expect(output).toContain("PASS\tforEach concurrency 3\t[1,4,9,16,25]");
  });

  it("links only the modules the program reaches", async () => {
    const { built } = await run("scorecard");

    expect(built.modules).not.toContain("effect.index");
    expect(built.modules).toContain("effect.Schema");
    expect(built.modules).not.toContain("effect.unstable.http.HttpClient");
  });

  it("drives timers and CC events as Streams, and runs finalizers on terminate", async () => {
    const { output } = await run("events", [
      { at: 1200, event: ["redstone"] },
      { at: 1500, event: ["char", "h"] },
      { at: 1600, event: ["key", 35, false] },
      { at: 1700, event: ["char", "i"] },
      { at: 1800, event: ["char", "!"] },
      { at: 4000, event: ["terminate"] },
    ]);

    const screen = screenLines(output, "computer").map((line) => line.replace(/^\d\d:\d\d:\d\d /u, ""));

    expect(screen).toContain("INFO typed: hi!");
    expect(screen).toContain("INFO redstone changed");
    expect(screen.filter((line) => line === "INFO tick").length).toBeGreaterThanOrEqual(4);
    expect(screen.at(-1)).toBe("INFO cleanup ran");
    expect(output).toContain("[stderr]\tTerminated");
  });

  it("draws on a monitor through Term and reports typed failures", async () => {
    const { output } = await run("screens");

    const monitor = screenLines(output, "monitor on top");
    const computer = screenLines(output, "computer").map((line) => line.replace(/^\d\d:\d\d:\d\d /u, ""));

    expect(monitor).toStrictEqual([
      "Status (39x12)",
      "shielding: LOW",
      "A long line that is wider than the moni",
      "tor wraps onto the next line by itself.",
    ]);

    expect(computer).toContain("WARN no printer attached");
    expect(computer.some((line) => line.startsWith("ERROR PeripheralNotFound"))).toBe(true);
    expect(output).toContain("[stderr]\texit code 1");
  });

  it("reuses the compiled libraries", async () => {
    await run("scorecard");

    const { built } = await run("scorecard");

    expect(built.libraries.every((library) => library.cached)).toBe(true);
  });

  it("fails on type errors in the program, with the location", () => {
    const entry = join(fixtures, "type-error.tmp.ts");

    writeFileSync(
      entry,
      'import * as Effect from "effect/Effect";\nexport const n: Effect.Effect<number> = Effect.succeed("x");\n',
    );

    try {
      expect(() => build({ entry })).toThrow(CompileFailed);
      expect(() => build({ entry })).toThrow(/type-error\.tmp\.ts\(2,14\)/u);
    } finally {
      rmSync(entry, { force: true });
    }
  });
});
