import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

  it("names the class in a static field initialized from `this`", () => {
    const out = prepareSource(
      'export class ClientAbort extends Context.Service<ClientAbort, true>()("k") {\n  static annotation = this.context(true)\n}',
      join(root, "rpc", "RpcSchema.ts"),
      root,
    );

    expect(out).toContain("static annotation = ClientAbort.context(true)");
  });

  it("makes SchemaAST's copy clear fields changed to undefined", () => {
    const effectSrc = join(dirname(createRequire(import.meta.url).resolve("effect/package.json")), "src");

    const out = prepareSource(
      readFileSync(join(effectSrc, "SchemaAST.ts"), "utf8"),
      join(root, "SchemaAST.ts"),
      root,
    );

    expect(out).toContain("if ((changes as any)[key] === clearedField) delete out[key]");
    expect(out).toContain("copy(ast, { encoding: (undefined) ?? clearedField })");
    expect(out).toContain("copyBody(ast, { encoding: encoding ?? clearedField })");
    expect(out).toContain("return p.parser(absentAs(p.type), s.options)");
    expect(out).toContain("const value = hasKey ? record[name] : absentAs(property.type)");
    expect(out).toContain("function acceptsUndefined(ast: AST): boolean");
  });

  it("tells SchemaIssue issues apart by their ast, not their possibly undefined annotations", () => {
    const effectSrc = join(dirname(createRequire(import.meta.url).resolve("effect/package.json")), "src");

    const out = prepareSource(
      readFileSync(join(effectSrc, "SchemaIssue.ts"), "utf8"),
      join(root, "SchemaIssue.ts"),
      root,
    );

    expect(out).toContain(': !("ast" in issue)');
    expect(out).not.toContain(': "annotations" in issue');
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
