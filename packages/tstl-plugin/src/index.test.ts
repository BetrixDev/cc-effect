import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { patchDelegatedYield } from "./index.ts";

const lualibDir = join(
  dirname(createRequire(import.meta.url).resolve("typescript-to-lua/package.json")),
  "dist/lualib/universal",
);

const helper = (name: string) => readFileSync(join(lualibDir, `${name}.lua`), "utf8");

const count = (code: string, needle: string) => code.split(needle).length - 1;

const delegatedYieldOf = (code: string) => code.slice(code.indexOf("function __TS__DelegatedYield"));

describe("patchDelegatedYield", () => {
  it("patches the helper so resumed values are forwarded", () => {
    const patched = patchDelegatedYield(helper("DelegatedYield"));

    expect(patched).toContain("local result = iterator:next(received)");
    expect(patched).toContain("received = coroutine.yield(result.value)");
  });

  it("leaves the same loop in helpers that require-minimal emits before it untouched", () => {
    const before = ["WeakMap", "Map", "Set", "PromiseAll"].map(helper).join("\n");
    const code = `${before}\n${helper("DelegatedYield")}`;

    const patched = patchDelegatedYield(code);

    expect(patched.slice(0, before.length)).toBe(before);
    expect(delegatedYieldOf(patched)).toContain("iterator:next(received)");
  });

  it("patches only the helper inside the full lualib bundle", () => {
    const bundle = helper("lualib_bundle");

    const patched = patchDelegatedYield(bundle);
    const unpatchedLoops = count(bundle, "local result = iterator:next()") - 1;

    expect(count(patched, "iterator:next(received)")).toBe(1);
    expect(count(patched, "local result = iterator:next()")).toBe(unpatchedLoops);
  });

  it("is idempotent", () => {
    const once = patchDelegatedYield(helper("DelegatedYield"));

    expect(patchDelegatedYield(once)).toBe(once);
  });

  it("ignores files without the helper", () => {
    const code = helper("WeakMap");

    expect(patchDelegatedYield(code)).toBe(code);
  });

  it("throws when the helper has an unknown shape", () => {
    expect(() =>
      patchDelegatedYield("local function __TS__DelegatedYield(iterable)\n    return nil\nend\n"),
    ).toThrow(/unexpected shape/u);
  });
});
