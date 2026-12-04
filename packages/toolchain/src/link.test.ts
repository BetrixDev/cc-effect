import { describe, expect, it } from "@effect/vitest";
import { bypassIndex, parseIndexExports } from "./effectIndex.ts";
import { link, moduleResolver, UnresolvedModule } from "./link.ts";

const runtime = { prelude: "-- prelude", postlualib: "-- postlualib", regex: "-- regex" };

const resolve = moduleResolver(
  new Map([
    ["effect", "effect"],
    ["@cc-effect/cc", "cc-effect.cc"],
  ]),
);

const loadMissing = (m: string) => (m === "main" ? 'require("missing.module")' : undefined);

const index = `/** docs */
export * as Effect from "./Effect.ts"
export * as Stream from "./Stream.ts"
export {
  /** @since 2.0.0 */
  identity,
  pipe as pipeline
} from "./Function.ts"`;

describe("moduleResolver", () => {
  it("maps package names and subpaths into library modules", () => {
    expect(resolve("effect")).toBe("effect.index");
    expect(resolve("effect/Stream")).toBe("effect.Stream");
    expect(resolve("@cc-effect/cc")).toBe("cc-effect.cc.index");
    expect(resolve("@cc-effect/cc/Term")).toBe("cc-effect.cc.Term");
  });

  it("leaves other names alone", () => {
    expect(resolve("src.main")).toBe("src.main");
    expect(resolve("effectful")).toBe("effectful");
  });
});

describe("parseIndexExports", () => {
  it("reads namespace and named re-exports", () => {
    const exports = parseIndexExports(index);

    expect(exports.get("Effect")).toStrictEqual({ module: "effect.Effect" });
    expect(exports.get("identity")).toStrictEqual({ module: "effect.Function", member: "identity" });
    expect(exports.get("pipeline")).toStrictEqual({ module: "effect.Function", member: "pipe" });
  });
});

describe("bypassIndex", () => {
  const exports = parseIndexExports(index);

  it("requires the defining modules instead of the index", () => {
    const code =
      'local ____effect = require("effect")\nlocal Effect = ____effect.Effect\nlocal pipe = ____effect.pipeline\n';

    const out = bypassIndex(code, exports);

    expect(out).not.toContain('require("effect")');
    expect(out).toContain('local Effect = require("effect.Effect")');
    expect(out).toContain('local pipe = require("effect.Function").pipe');
  });

  it("keeps the index when the module table itself is used", () => {
    const code = 'local ____effect = require("effect")\nlocal all = ____effect\n';

    expect(bypassIndex(code, exports)).toBe(code);
  });

  it("keeps the index when a name is not a known re-export", () => {
    const code = 'local ____effect = require("effect")\nlocal x = ____effect.Unknown\n';

    expect(bypassIndex(code, exports)).toBe(code);
  });
});

describe("link", () => {
  const modules = new Map([
    ["main", 'local a = require("effect/Effect")\nprint(a)'],
    ["effect.Effect", 'local b = require("effect.internal")\nreturn {}'],
    ["effect.internal", "return {}"],
    ["effect.unused", "return {}"],
  ]);

  it("includes only modules reachable from the entry, each loaded lazily", () => {
    const { code, modules: linked } = link({ entry: "main", load: (m) => modules.get(m), resolve, runtime });

    expect(linked).toStrictEqual(["main", "effect.Effect", "effect.internal"]);
    expect(code).toContain('__lazy("effect.Effect",function(...)');
    expect(code).toMatch(/\w+\("effect\.Effect"\)/u);
    expect(code).not.toContain("effect.unused");
  });

  it("runs the entry and then the event loop", () => {
    const { code } = link({ entry: "main", load: (m) => modules.get(m), resolve, runtime });

    expect(code.trimEnd().endsWith("__P.runLoop()")).toBe(true);
    expect(code.indexOf("-- prelude")).toBeLessThan(code.indexOf('__lazy("'));
  });

  it("keeps its modules to itself, so running the bundle again loads them afresh", () => {
    const { code } = link({ entry: "main", load: (m) => modules.get(m), resolve, runtime });

    expect(code).not.toContain("package.");
  });

  it("runs a module that registers itself with another when it is required", () => {
    const registering = new Map([
      ["main", 'local a = require("effect/Effect")\nlocal r = require("effect/Registers")\nprint(a)'],
      ["effect.Effect", "return {}"],
      ["effect.Registers", 'local registry = require("effect.internal")\nregistry:load(1)\nreturn {}'],
      ["effect.internal", "return {}"],
    ]);

    const { code } = link({ entry: "main", load: (m) => registering.get(m), resolve, runtime });

    expect(code.match(/end,true\)/gu)).toHaveLength(1);
    expect(code.indexOf("end,true)")).toBeGreaterThan(code.indexOf('__lazy("effect.Registers"'));
  });

  it("reports a require nothing provides", () => {
    expect(() => link({ entry: "main", load: loadMissing, resolve, runtime })).toThrow(UnresolvedModule);
  });
});
