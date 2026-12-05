import { describe, expect, it } from "@effect/vitest";
import { renameLocals } from "./rename.ts";

describe("renameLocals", () => {
  it("renames locals and parameters, not globals, fields or labels", () => {
    expect(
      renameLocals(
        "local value = print\nlocal function twice(count) return { count = count * 2 } end\n::skip:: goto skip\nvalue(twice(1).count, other)",
      ),
    ).toBe(
      "local a = print\nlocal function b(c) return { count = c * 2 } end\n::skip:: goto skip\na(b(1).count, other)",
    );
  });

  it("binds the right side of a local to the outer variable", () => {
    expect(renameLocals("local x = 1\ndo local x = x + 1 end")).toBe("local a = 1\ndo local b = a + 1 end");
  });

  it("never shadows a local still in scope", () => {
    expect(renameLocals("local outer = 1\nlocal function f(arg) return outer + arg end")).toBe(
      "local a = 1\nlocal function b(c) return a + c end",
    );
  });

  it("skips names that are globals anywhere in the chunk", () => {
    expect(renameLocals("local first = 1\nprint(a, b)")).toBe("local c = 1\nprint(a, b)");
  });

  it("lets a repeat condition see the loop body's locals", () => {
    expect(renameLocals("repeat local done = true until done")).toBe("repeat local a = true until a");
  });

  it("keeps the implicit self of methods", () => {
    expect(renameLocals("local self = 1\nlocal t = {}\nfunction t:m(x) return self, x end")).toBe(
      "local a = 1\nlocal b = {}\nfunction b:m(c) return self, c end",
    );
  });
});
