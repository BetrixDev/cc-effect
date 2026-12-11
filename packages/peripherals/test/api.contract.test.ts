import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";

interface Api {
  readonly peripherals: ReadonlyArray<{
    readonly type: string;
    readonly methods: ReadonlyArray<string>;
    readonly events: ReadonlyArray<string>;
  }>;
}

const api: Api = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "..", "mod", "api.json"), "utf8"),
);

const sources = Object.fromEntries(
  readdirSync(join(import.meta.dirname, "..", "src"))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => [file, readFileSync(join(import.meta.dirname, "..", "src", file), "utf8")]),
);

const wrappers = { player_stats: "PlayerStats.ts", claim_link: "ClaimLink.ts" } as const;

const quoted = (source: string, pattern: RegExp) =>
  [...source.matchAll(pattern)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));

describe("the TypeScript wrappers match mod/api.json", () => {
  it.each(Object.entries(wrappers))(
    "%s wraps every method and event the mod has, and no others",
    (type, file) => {
      const peripheral = api.peripherals.find((p) => p.type === type);
      const source = sources[file] ?? "";

      expect(peripheral).toBeDefined();

      const called = new Set(quoted(source, /device\s*\.get\([^,]+,\s*"(\w+)"/gu));
      const events = new Set(quoted(source, /\.events\(\s*"(\w+)"/gu));

      expect([...called].toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
        [...(peripheral?.methods ?? [])].toSorted((a, b) => a.localeCompare(b)),
      );

      expect([...events].toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
        [...(peripheral?.events ?? [])].toSorted((a, b) => a.localeCompare(b)),
      );
    },
  );
});
