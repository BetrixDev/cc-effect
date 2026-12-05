import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const PackageJson = Schema.Struct({
  name: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  "cc-effect": Schema.optional(Schema.Struct({ source: Schema.String })),
});

const EMPTY: typeof PackageJson.Type = {};

const decodePackageJson = Schema.decodeUnknownOption(Schema.fromJsonString(PackageJson));

/** The fields of a `package.json` the toolchain reads; missing or malformed fields are absent. */
export const readPackageJson = (file: string) =>
  Option.getOrElse(decodePackageJson(readFileSync(file, "utf8")), () => EMPTY);

/** The real path of `name`'s `package.json`, found by walking `node_modules` up from `from`. */
export const packageJsonOf = (name: string, from: string) => {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name, "package.json");

    if (existsSync(candidate)) {
      return realpathSync(candidate);
    }

    if (dirname(dir) === dir) {
      return undefined;
    }
  }
};

/** Module names of a package: `"effect"` -> `effect`, `"@cc-effect/cc"` -> `cc-effect.cc`. */
export const modulePrefix = (packageName: string) => packageName.replace(/^@/u, "").replaceAll("/", ".");

/** A dependency written in TypeScript for CC (`"cc-effect": { "source": "./src/index.ts" }`). */
export interface LuaPackage {
  readonly name: string;
  readonly dir: string;
  readonly source: string;
}

const luaPackageAt = (packageJson: string) => {
  const json = readPackageJson(packageJson);
  const source = json["cc-effect"]?.source;

  if (source === undefined || json.name === undefined) {
    return undefined;
  }

  const luaPackage: LuaPackage = {
    name: json.name,
    dir: dirname(packageJson),
    source: resolve(dirname(packageJson), source),
  };

  return luaPackage;
};

/** The Lua packages a project depends on, directly or through other Lua packages. */
export const findLuaPackages = (projectDir: string) => {
  const found = new Map<string, LuaPackage>();

  const visit = (dir: string) => {
    const own = join(dir, "package.json");

    if (!existsSync(own)) {
      return;
    }

    for (const name of Object.keys(readPackageJson(own).dependencies ?? {})) {
      const packageJson = found.has(name) ? undefined : packageJsonOf(name, dir);
      const luaPackage = packageJson === undefined ? undefined : luaPackageAt(packageJson);

      if (luaPackage !== undefined) {
        found.set(name, luaPackage);

        visit(luaPackage.dir);
      }
    }
  };

  visit(projectDir);

  return [...found.values()];
};

/** The nearest directory above `file` with a `package.json`: the project a program belongs to. */
export const projectRootOf = (file: string) => {
  for (let dir = dirname(file); dirname(dir) !== dir; dir = dirname(dir)) {
    if (existsSync(join(dir, "package.json"))) {
      return dir;
    }
  }

  return dirname(file);
};
