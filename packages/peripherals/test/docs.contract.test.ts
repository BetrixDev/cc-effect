import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";

interface Api {
  readonly peripherals: ReadonlyArray<{
    readonly type: string;
    readonly methods: ReadonlyArray<string>;
    readonly events: ReadonlyArray<string>;
  }>;
}

const repo = join(import.meta.dirname, "..", "..", "..");

const api: Api = JSON.parse(readFileSync(join(repo, "mod", "api.json"), "utf8"));

const pages = { player_stats: "stats-reader.mdx", claim_link: "claim-link.mdx" } as const;

const documented = (page: string) =>
  [
    ...readFileSync(
      join(repo, "apps", "docs", "content", "docs", "cc-effect-peripherals", page),
      "utf8",
    ).matchAll(/^### `(\w+)/gmu),
  ].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));

const sorted = (names: Iterable<string>) => [...names].toSorted((a, b) => a.localeCompare(b));

describe("the Lua docs match mod/api.json", () => {
  it.each(Object.entries(pages))(
    "%s's page documents every method and event, and no others",
    (type, page) => {
      const peripheral = api.peripherals.find((p) => p.type === type);

      expect(peripheral).toBeDefined();

      expect(sorted(documented(page))).toStrictEqual(
        sorted([...(peripheral?.methods ?? []), ...(peripheral?.events ?? [])]),
      );
    },
  );

  it("has a page for every peripheral the mod has", () => {
    expect(sorted(api.peripherals.map((p) => p.type))).toStrictEqual(sorted(Object.keys(pages)));
  });
});
