import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import manifest from "../package.json" with { type: "json" };
import { projectFiles } from "./template.ts";
import { projectDependencies } from "./versions.ts";

const repo = join(import.meta.dirname, "..", "..", "..");

const Versions = Schema.Record(Schema.String, Schema.String);

const Manifest = Schema.Struct({
  version: Schema.optionalKey(Schema.String),
  dependencies: Schema.optionalKey(Versions),
  workspaces: Schema.optionalKey(Schema.Struct({ catalog: Versions })),
});

const readText = (file: string) => readFileSync(join(repo, file), "utf8");

const readManifest = (file: string) => Schema.decodeSync(Schema.fromJsonString(Manifest))(readText(file));

const hello = (file: string) => readText(join("examples", "hello", file));

const pinned = Object.entries({
  ...projectDependencies.dependencies,
  ...projectDependencies.devDependencies,
});

const catalog = readManifest("package.json").workspaces?.catalog ?? {};

const folderOf = (name: string) =>
  name === "@cc-effect/cli" ? "apps/cli" : `packages/${name.slice("@cc-effect/".length)}`;

describe("the scaffold against the workspace", () => {
  const files = projectFiles("my-base");

  it("matches examples/hello, which the workspace builds and typechecks", () => {
    expect(files["src/main.ts"]).toBe(hello("src/main.ts"));
    expect(JSON.parse(files["tsconfig.json"])).toEqual(JSON.parse(hello("tsconfig.json")));
  });

  it("pins third-party packages to the workspace catalog", () => {
    const thirdParty = pinned.filter(([name]) => !name.startsWith("@cc-effect/") && name !== "typescript");

    expect(thirdParty).toEqual(thirdParty.map(([name]) => [name, catalog[name]]));
  });

  it("uses the TypeScript the Lua toolchain is built with", () => {
    const toolchain = readManifest("packages/toolchain/package.json").dependencies ?? {};

    expect(projectDependencies.devDependencies.typescript).toBe(toolchain["typescript"]);
  });

  it("releases the @cc-effect packages in lockstep with the scaffolder", () => {
    const ours = pinned.filter(([name]) => name.startsWith("@cc-effect/")).map(([name]) => name);

    expect(ours.map((name) => [name, readManifest(`${folderOf(name)}/package.json`).version])).toEqual(
      ours.map((name) => [name, manifest.version]),
    );
  });
});
