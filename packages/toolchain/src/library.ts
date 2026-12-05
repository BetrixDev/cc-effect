import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import * as tstl from "typescript-to-lua";
import { CompileFailed, toDiagnostic } from "./diagnostics.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { modulePrefix, packageJsonOf, readPackageJson } from "./packages.ts";
import type { LuaPackage } from "./packages.ts";
import { prepareEffectSource } from "./prepass.ts";
import { checkedEmit, compilerOptions, emit, languageExtensions, readTsconfig } from "./tstl.ts";
import type { TransformStats } from "./transform.ts";

const LUALIB = "lualib_bundle";

const effectPackageJson = packageJsonOf("effect", import.meta.dirname) ?? "";

/** The `effect` version the toolchain compiles; programs must type-check against the same one. */
export const effectVersion = readPackageJson(effectPackageJson).version ?? "unknown";

/** A library compiled to Lua: its module prefix, where the modules are, and diagnostics. */
export interface Library {
  readonly packageName: string;
  readonly prefix: string;
  readonly dir: string;
  readonly cached: boolean;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly stats: TransformStats;
}

const walkFiles: (dir: string, keep: (name: string) => boolean) => ReadonlyArray<string> = (dir, keep) =>
  readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) {
        return entry.name === "node_modules" ? [] : walkFiles(path, keep);
      }

      return keep(entry.name) ? [path] : [];
    })
    .toSorted();

const toolchainHash = () => {
  const hash = createHash("sha256").update(`${effectVersion}\n${tstl.version}\n`);

  for (const file of walkFiles(import.meta.dirname, (name) =>
    /^(?:transform|shimmed|analysis|prepass|tstl|library)\.[jt]s$/u.test(name),
  )) {
    hash.update(readFileSync(file));
  }

  return hash.digest("hex");
};

const hashOf = (base: string, files: ReadonlyArray<string>) => {
  const hash = createHash("sha256").update(base);

  for (const file of files) {
    hash.update(file).update(readFileSync(file));
  }

  return hash.digest("hex").slice(0, 16);
};

const writeLibrary = (
  dir: string,
  compile: (work: string) => {
    readonly modules: ReadonlyMap<string, string>;
    readonly diagnostics: ReadonlyArray<Diagnostic>;
  },
) => {
  const work = `${dir}.tmp-${process.pid}`;

  rmSync(work, { recursive: true, force: true });

  mkdirSync(work, { recursive: true });

  const { modules, diagnostics } = compile(work);

  for (const [module, code] of modules) {
    const file = join(work, "lua", `${module.replaceAll(".", "/")}.lua`);

    mkdirSync(dirname(file), { recursive: true });

    writeFileSync(file, code);
  }

  writeFileSync(join(work, "diagnostics.txt"), diagnostics.map((d) => `${d.category}: ${d.text}`).join("\n"));

  rmSync(dir, { recursive: true, force: true });

  renameSync(work, dir);
};

const subpathModules = (effectSrc: string, folders: ReadonlyArray<string>) =>
  folders.flatMap((folder) => {
    const dir = join(effectSrc, folder);

    return existsSync(dir)
      ? readdirSync(dir)
          .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts"))
          .map((file) => join(dir, file))
      : [];
  });

/**
 * Compiles `effect` from its TypeScript source to Lua modules under `cacheDir`, once per `effect`
 * version and toolchain build, with the host-neutral `effect/ui` modules (not `ui/html` or
 * `ui/testing`) and the `effect/rpc` modules, which `effect`'s index doesn't reach. TSTL diagnostics are returned, not thrown: most are about code CC
 * programs never reach (Node-only APIs); the list is kept in the library's `diagnostics.txt`.
 */
export const compileEffect = (cacheDir: string) => {
  const dir = join(resolve(cacheDir), `effect-${effectVersion}-${toolchainHash().slice(0, 16)}`);
  const cached = existsSync(join(dir, "lua", "effect", "index.lua"));
  const stats: TransformStats = {};
  let diagnostics: ReadonlyArray<Diagnostic> = [];

  if (!cached) {
    writeLibrary(dir, (work) => {
      const src = join(work, "src");

      prepareEffectSource(join(dirname(effectPackageJson), "src"), join(src, "effect"));

      const program = ts.createProgram({
        rootNames: [
          join(src, "effect", "index.ts"),
          ...subpathModules(join(src, "effect"), ["ui", "rpc"]),
          languageExtensions,
        ],
        options: compilerOptions(src, join(work, "lua"), ["effect"]),
      });

      const emitted = emit(program, join(work, "lua"), stats);

      diagnostics = emitted.diagnostics.map(toDiagnostic);

      return { modules: emitted.modules, diagnostics };
    });
  }

  const library: Library = { packageName: "effect", prefix: "effect", dir, cached, diagnostics, stats };

  return library;
};

const prefixModules = (modules: ReadonlyMap<string, string>, prefix: string) => {
  const names = new Set([...modules.keys()].filter((m) => m !== LUALIB));
  const prefixed = new Map<string, string>();

  for (const name of names) {
    const code = (modules.get(name) ?? "").replaceAll(/require\("([^"]+)"\)/gu, (match, required: string) =>
      names.has(required) ? `require("${prefix}.${required}")` : match,
    );

    prefixed.set(`${prefix}.${name}`, code);
  }

  return prefixed;
};

/**
 * Compiles a Lua package from its TypeScript source, in place (TSTL emits nothing under
 * `node_modules`, so this works for workspace packages), cached by a hash of its source.
 */
export const compileLuaPackage = (
  luaPackage: LuaPackage,
  external: ReadonlyArray<string>,
  cacheDir: string,
) => {
  if (luaPackage.source.split(/[\\/]/u).includes("node_modules")) {
    throw new CompileFailed([
      {
        category: "error",
        text: `${luaPackage.name}: only workspace Lua packages are supported (found under node_modules)`,
      },
    ]);
  }

  const rootDir = dirname(luaPackage.source);
  const prefix = modulePrefix(luaPackage.name);
  const tsconfigFile = join(luaPackage.dir, "tsconfig.json");
  const sources = walkFiles(rootDir, (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  const hash = hashOf(toolchainHash(), existsSync(tsconfigFile) ? [...sources, tsconfigFile] : sources);
  const dir = join(resolve(cacheDir), `${prefix}-${hash}`);
  const cached = existsSync(join(dir, "lua", ...prefix.split("."), "index.lua"));
  const stats: TransformStats = {};
  let diagnostics: ReadonlyArray<Diagnostic> = [];

  if (!cached) {
    writeLibrary(dir, (work) => {
      const outDir = join(work, "out");

      const program = ts.createProgram({
        rootNames: [luaPackage.source, languageExtensions],
        options: compilerOptions(rootDir, outDir, ["effect", ...external], readTsconfig(luaPackage.dir)),
      });

      const compiled = checkedEmit(program, outDir, stats);

      diagnostics = compiled.warnings;

      return { modules: prefixModules(compiled.modules, prefix), diagnostics };
    });
  }

  const library: Library = { packageName: luaPackage.name, prefix, dir, cached, diagnostics, stats };

  return library;
};

/** Reads a module of a compiled library, or `undefined` if it has none by that name. */
export const loadLibraryModule = (library: Library, module: string) => {
  const file = join(library.dir, "lua", `${module.replaceAll(".", "/")}.lua`);

  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
};
