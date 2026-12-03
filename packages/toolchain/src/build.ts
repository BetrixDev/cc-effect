import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Diagnostic } from "./diagnostics.ts";
import { bypassIndex, parseIndexExports } from "./effectIndex.ts";
import { compileEffect, compileLuaPackage, loadLibraryModule } from "./library.ts";
import type { Library } from "./library.ts";
import { link, moduleResolver } from "./link.ts";
import type { Runtime } from "./link.ts";
import { findLuaPackages, projectRootOf } from "./packages.ts";
import { compileProgram } from "./program.ts";

const luaDir = join(import.meta.dirname, "..", "lua");

const readLua = (name: string) => readFileSync(join(luaDir, `${name}.lua`), "utf8");

/** The Lua runtime (shims, event loop, regex engine) linked into every program. */
export const runtime: Runtime = {
  prelude: readLua("prelude"),
  postlualib: readLua("postlualib"),
  regex: readLua("regex"),
};

/** A built program: one Lua file, plus what went into it. */
export interface Built {
  readonly code: string;
  readonly modules: ReadonlyArray<string>;
  readonly libraries: ReadonlyArray<Library>;
  readonly warnings: ReadonlyArray<Diagnostic>;
}

/** The default cache for compiled libraries: `.cc-effect/cache` in the program's project. */
export const defaultCacheDir = (projectDir: string) => join(projectDir, ".cc-effect", "cache");

/**
 * Compiles a program written against `effect` into one Lua file that runs on CC: Tweaked. Its Lua
 * packages (dependencies marked `"cc-effect": { "source": ... }`) and `effect` itself are compiled
 * as libraries and cached; the first build compiles `effect` (about 15 s), later ones reuse it.
 */
export const build = (options: { readonly entry: string; readonly cacheDir?: string | undefined }) => {
  const entry = resolve(options.entry);
  const luaPackages = findLuaPackages(projectRootOf(entry));
  const external = luaPackages.map((p) => p.name);
  const program = compileProgram(entry, external);
  const cacheDir = options.cacheDir ?? defaultCacheDir(program.root);
  const effect = compileEffect(cacheDir);
  const packages = luaPackages.map((p) => compileLuaPackage(p, external, cacheDir));
  const libraries = [effect, ...packages];
  const indexExports = parseIndexExports(readFileSync(join(effect.dir, "src", "effect", "index.ts"), "utf8"));

  const withoutIndex = (code: string | undefined) =>
    code === undefined ? undefined : bypassIndex(code, indexExports);

  const load = (module: string) => {
    if (module === "lualib_bundle") {
      return loadLibraryModule(effect, module);
    }

    const own = program.modules.get(module);

    if (own !== undefined) {
      return withoutIndex(own);
    }

    const owner = packages.find((p) => module.startsWith(`${p.prefix}.`));

    return owner === undefined
      ? loadLibraryModule(effect, module)
      : withoutIndex(loadLibraryModule(owner, module));
  };

  const linked = link({
    entry: program.entryModule,
    load,
    resolve: moduleResolver(new Map(libraries.map((l) => [l.packageName, l.prefix]))),
    runtime,
    shakeable: (module) => !program.modules.has(module),
  });

  const built: Built = {
    code: linked.code,
    modules: linked.modules,
    libraries,
    warnings: [...program.warnings, ...packages.flatMap((p) => p.diagnostics)],
  };

  return built;
};
