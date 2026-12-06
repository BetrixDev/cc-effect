import { describe, expect, it } from "@effect/vitest";

import { packageNameFor, projectFiles } from "./template.ts";

describe("packageNameFor", () => {
  it("keeps a valid name", () => {
    expect(packageNameFor("my-base")).toBe("my-base");
  });

  it("lowercases and replaces what npm refuses", () => {
    expect(packageNameFor("My Base!")).toBe("my-base");
    expect(packageNameFor("_hidden")).toBe("hidden");
  });

  it("falls back when nothing is left", () => {
    expect(packageNameFor("!!!")).toBe("cc-effect-app");
  });
});

describe("projectFiles", () => {
  const files = projectFiles("my-base");

  it("names the package and wires the CLI scripts", () => {
    expect(JSON.parse(files["package.json"])).toMatchObject({
      name: "my-base",
      scripts: { dev: "cc-effect dev", build: "cc-effect build" },
    });
  });

  it("ignores the session file that holds the dev token", () => {
    expect(files[".gitignore"]).toContain(".cc-effect");
  });
});
