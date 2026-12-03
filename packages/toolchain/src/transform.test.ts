import { describe, expect, it } from "@effect/vitest";
import ts from "typescript";
import { makeTransformer } from "./transform.ts";
import type { TransformStats } from "./transform.ts";

const FILE = "/virtual/main.ts";

const transform = (code: string) => {
  const options: ts.CompilerOptions = {
    strict: true,
    target: ts.ScriptTarget.ESNext,
    lib: ["lib.esnext.d.ts"],
    types: [],
  };

  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);

  host.getSourceFile = (name, languageVersion, ...rest) =>
    name === FILE
      ? ts.createSourceFile(name, code, languageVersion)
      : getSourceFile(name, languageVersion, ...rest);

  const program = ts.createProgram({ rootNames: [FILE], options, host });
  const source = program.getSourceFile(FILE);

  if (source === undefined) {
    throw new Error("virtual source file missing");
  }

  const stats: TransformStats = {};
  const result = ts.transform(source, [makeTransformer(program, stats)]);
  const [transformed] = result.transformed;
  const output = transformed === undefined ? "" : ts.createPrinter().printFile(transformed);

  result.dispose();

  return { output, stats };
};

describe("makeTransformer", () => {
  it("keeps JS falsiness of 0 and the empty string in || and &&", () => {
    const { output } = transform("export const f = (n: number, s: string) => [n || s, s && n]");

    expect(output).toContain("__P.orElse(n, () => s)");
    expect(output).toContain("__P.andThen(s, () => n)");
  });

  it("wraps conditions that may be 0 or empty, and leaves booleans alone", () => {
    const { output } = transform("export const f = (n: number, b: boolean) => { if (n) {} if (b) {} }");

    expect(output).toContain("if (__P.truthy(n))");
    expect(output).toContain("if (b)");
  });

  it("turns regex literals into the Lua regex engine", () => {
    const { output } = transform("export const r = /ab+c/gi");

    expect(output).toContain('__P.RegExp("ab+c", "gi")');
  });

  it("turns `arguments` into a rest parameter that keeps the declared names", () => {
    const { output } = transform("export function f(a: number, b?: number) { return arguments.length + a }");

    expect(output).toContain("function f(...__arguments)");
    expect(output).toContain("let [a, b] = __arguments");
    expect(output).toContain("__arguments.length + a");
  });

  it("renames private names", () => {
    const { output } = transform("export class C { #x = 1; get() { return this.#x } }");

    expect(output).toContain("__priv_x = 1");
    expect(output).toContain("this.__priv_x");
  });

  it("turns prototype-style constructor functions into classes", () => {
    const { output, stats } = transform(
      "function Point(this: { x: number }, x: number) { this.x = x }\nPoint.prototype = { norm() { return 1 } }",
    );

    expect(output).toContain("class Point");
    expect(output).toContain("__P.setClassProto(Point,");
    expect(stats["ctorFns"]).toBe(1);
  });

  it("names anonymous class expressions, which crash TSTL", () => {
    const { output } = transform("export const make = () => class { x = 1 }");

    expect(output).toContain("class ____AnonClass");
  });

  it("routes untyped call/apply/bind and Object statics through shims", () => {
    const { output } = transform(
      "export const f = (g: unknown, o: object) => [(g as any).call(o, 1), Object.is(o, o)]",
    );

    expect(output).toContain("__P.fn_call((g as any), o, 1)");
    expect(output).toContain("__P.Object_is(o, o)");
  });
});
