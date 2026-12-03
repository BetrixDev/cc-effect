import { describe, expect, it } from "@effect/vitest";
import { minifyLua } from "./minify.ts";

describe("minifyLua", () => {
  it("drops comments and spaces, keeping line breaks", () => {
    expect(minifyLua("local x = 1 -- one\n  --[[ two\n  lines ]] local y = x + 2\n")).toBe(
      "local x=1\n\nlocal y=x+2\n",
    );
  });

  it("keeps the spaces that separate tokens", () => {
    expect(minifyLua("local a = - -b\nreturn a .. 1 .. x")).toBe("local a=- -b\nreturn a..1 ..x");
  });

  it("keeps strings as they are", () => {
    const strings = String.raw`f("a  -- b", 'c\' d', [==[ e ]] -- ]==])`;

    expect(minifyLua(strings)).toBe(strings.replaceAll(", ", ","));
  });

  it("reads numbers with fractions and exponents as one token", () => {
    expect(minifyLua("x = .5 + 1e-3 - 0x1E-1 + 0x1p-2")).toBe("x=.5+1e-3-0x1E-1+0x1p-2");
  });

  it("does not open a long string from two brackets", () => {
    expect(minifyLua("t[ [[k]] ] = a [ [=[v]=] ]")).toBe("t[ [[k]]]=a[ [=[v]=]]");
  });
});
