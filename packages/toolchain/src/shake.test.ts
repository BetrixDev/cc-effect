import { describe, expect, it } from "@effect/vitest";
import { shake } from "./shake.ts";

const library = (module: string) => module !== "main";

const shaken = (sources: Record<string, string>) => shake(new Map(Object.entries(sources)), "main", library);

const reexport = (module: string) => [
  "do",
  `    local ____export = require("${module}")`,
  "    for ____exportKey, ____exportValue in pairs(____export) do",
  '        if ____exportKey ~= "default" then',
  "            ____exports[____exportKey] = ____exportValue",
  "        end",
  "    end",
  "end",
];

describe("shake", () => {
  it("keeps the exports a program uses, and what they use", () => {
    const result = shaken({
      main: 'local ____M = require("m")\nprint(____M.used())',
      m: [
        "local ____exports = {}",
        "local function helper() return 1 end",
        "local function unrelated() return 2 end",
        "function ____exports.used() return helper() end",
        "function ____exports.unused() return unrelated() end",
        "return ____exports",
      ].join("\n"),
    });

    expect(result.get("m")).toBe(
      "local ____exports = {};\nlocal function helper() return 1 end;\nfunction ____exports.used() return helper() end;\nreturn ____exports",
    );
  });

  it("keeps a class's setup with its exported name", () => {
    const result = shaken({
      main: 'local ____M = require("m")\nprint(____M.Foo)',
      m: [
        "local ____exports = {}",
        "____exports.Foo = __TS__Class()",
        "local Foo = ____exports.Foo",
        'Foo.name = "Foo"',
        "function Foo.prototype.____constructor(self) end",
        "__TS__ClassExtends(Foo, Base)",
        "return ____exports",
      ].join("\n"),
    });

    expect(result.get("m")?.split(";\n")).toHaveLength(7);
  });

  it("keeps statements with effects of their own", () => {
    const result = shaken({
      main: 'local ____M = require("m")\nprint(____M.x)',
      m: 'local ____exports = {}\nregister("m")\n____exports.x = 1\nreturn ____exports',
    });

    expect(result.get("m")).toContain('register("m")');
  });

  it("keeps a whole module used other than through its fields", () => {
    const result = shaken({
      main: 'local ____M = require("m")\nfor k in pairs(____M) do print(k) end',
      m: "local ____exports = {}\n____exports.a = 1\n____exports.b = 2\nreturn ____exports",
    });

    expect(result.get("m")).toContain("____exports.b = 2");
  });

  it("drops modules nothing reaches", () => {
    const result = shaken({
      main: 'local ____M = require("m")\nprint(____M.a)',
      m: 'local ____exports = {}\nlocal ____N = require("n")\n____exports.a = 1\n____exports.b = ____N.b\nreturn ____exports',
      n: "local ____exports = {}\n____exports.b = 1\nreturn ____exports",
    });

    expect([...result.keys()]).toStrictEqual(["main", "m"]);
  });

  it("never shakes the program's own modules", () => {
    const source = "local function unused() end\nprint(1)";

    expect(shaken({ main: source }).get("main")).toBe(source);
  });

  it("follows a field through `export * from` re-exports, keeping only what is used", () => {
    const result = shaken({
      main: 'local ____M = require("barrel")\nprint(____M.used)',
      barrel: ["local ____exports = {}", ...reexport("a"), ...reexport("b"), "return ____exports"].join("\n"),
      a: "local ____exports = {}\n____exports.used = 1\n____exports.unusedA = 2\nreturn ____exports",
      b: "local ____exports = {}\n____exports.unusedB = 3\nreturn ____exports",
    });

    expect(result.get("a")).toBe("local ____exports = {};\n____exports.used = 1;\nreturn ____exports");

    expect(result.has("b")).toBe(false);

    expect(result.get("barrel")).toContain('require("a")');
  });

  it("keeps every re-exported module whole when the barrel is used as a whole", () => {
    const result = shaken({
      main: 'local ____M = require("barrel")\nfor k in pairs(____M) do print(k) end',
      barrel: ["local ____exports = {}", ...reexport("a"), "return ____exports"].join("\n"),
      a: "local ____exports = {}\n____exports.x = 1\n____exports.y = 2\nreturn ____exports",
    });

    expect(result.get("a")).toContain("____exports.y = 2");
  });
});
