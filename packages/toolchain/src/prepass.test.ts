import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { prepareSource } from "./prepass.ts";

const root = mkdtempSync(join(tmpdir(), "prepass-"));

mkdirSync(join(root, "unstable"));

mkdirSync(join(root, "testing"));

writeFileSync(join(root, "Cause.ts"), "");

writeFileSync(join(root, "testing", "index.ts"), "");

describe("prepareSource", () => {
  it("types `arguments` as an array so TSTL indexes it from 1", () => {
    const out = prepareSource(
      "function f(this: unknown) { const a: IArguments = arguments }",
      join(root, "F.ts"),
      root,
    );

    expect(out).toContain("const a: ReadonlyArray<any> = arguments");
  });

  it("points imports of the package's own name at the source copy", () => {
    const out = prepareSource(
      'import * as Cause from "effect/Cause"\nimport { Effect } from "effect"\nimport * as T from "effect/testing"',
      join(root, "unstable", "Http.ts"),
      root,
    );

    expect(out).toContain('import * as Cause from "../Cause.ts"');
    expect(out).toContain('import { Effect } from "../index.ts"');
    expect(out).toContain('import * as T from "../testing/index.ts"');
  });

  it("exports private bindings of modules over the local limit", () => {
    const privates = Array.from({ length: 91 }, (_, i) => `const p${i} = ${i}`).join("\n");

    const out = prepareSource(`${privates}\nexport const x = 1`, join(root, "Big.ts"), root);

    expect(out).toContain("export const p0 = 0");
    expect(out).toContain("export const p90 = 90");
    expect(out).not.toContain("export export");
  });

  it("leaves small modules' private bindings alone", () => {
    const out = prepareSource("const p = 1\nexport const x = p", join(root, "Small.ts"), root);

    expect(out).toBe("const p = 1\nexport const x = p");
  });
});
