import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import yieldPlugin from "@cc-effect/tstl-plugin";
import ts from "typescript";
import * as tstl from "typescript-to-lua";
import { CompileFailed, isReported, toDiagnostic } from "./diagnostics.ts";
import { packageJsonOf } from "./packages.ts";
import { makeTransformer } from "./transform.ts";
import type { TransformStats } from "./transform.ts";

/** TSTL's language extensions (`LuaMultiReturn` and friends), added to every compilation. */
export const languageExtensions = join(
  dirname(packageJsonOf("@typescript-to-lua/language-extensions", import.meta.dirname) ?? ""),
  "index.d.ts",
);

/** `src/x/y.lua` -> `src.x.y`. Dots inside a file or folder name become `_`, as TSTL names them. */
export const toModuleName = (path: string) =>
  path
    .replace(/\.(?:lua|tsx?)$/u, "")
    .split(/[\\/]/u)
    .map((segment) => segment.replaceAll(".", "_"))
    .join(".");

/** The compiler options a project's `tsconfig.json` sets, if it has one. */
export const readTsconfig = (dir: string) => {
  const file = join(dir, "tsconfig.json");

  if (!existsSync(file)) {
    return undefined;
  }

  const host: ts.ParseConfigFileHost = { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined };

  return ts.getParsedCommandLineOfConfigFile(file, {}, host)?.options;
};

/**
 * Options for every compilation. Code generation is fixed (programs and libraries must agree on
 * calling conventions); only type settings (`types`, `typeRoots`) come from the project's tsconfig.
 * `external` packages' imports are left as `require` names for the linker.
 */
export const compilerOptions = (
  rootDir: string,
  outDir: string,
  external: ReadonlyArray<string>,
  project?: ts.CompilerOptions,
) => {
  const options: tstl.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.esnext.d.ts"],
    types: project?.types ?? [],
    strict: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    preserveSymlinks: true,
    rootDir,
    outDir,
    luaTarget: tstl.LuaTarget.Lua52,
    luaLibImport: tstl.LuaLibImportKind.Require,
    noHeader: true,
    removeComments: true,
    noResolvePaths: external.flatMap((name) => [name, `${name}/*`, `${name}/**`]),
  };

  if (project?.typeRoots !== undefined) {
    options.typeRoots = project.typeRoots;
  }

  if (project?.["configFilePath"] !== undefined) {
    options["configFilePath"] = project["configFilePath"];
  }

  return options;
};

/** Runs TSTL with the toolchain's transformer and `yield*` plugin; modules come back in memory. */
export const emit = (program: ts.Program, outDir: string, stats: TransformStats) => {
  const modules = new Map<string, string>();

  const result = new tstl.Transpiler().emit({
    program,
    customTransformers: { before: [makeTransformer(program, stats)] },
    plugins: [yieldPlugin],
    writeFile: (fileName, code) => {
      modules.set(toModuleName(relative(outDir, fileName)), code);
    },
  });

  return { modules, diagnostics: result.diagnostics.filter(isReported) };
};

const own = (d: ts.Diagnostic) => d.file === undefined || !d.file.fileName.includes("/node_modules/");

/**
 * Type-checks, then emits. Throws {@link CompileFailed} on errors in the compiled files themselves
 * (dependencies under `node_modules` are not reported); returns warnings.
 */
export const checkedEmit = (program: ts.Program, outDir: string, stats: TransformStats) => {
  const checked = ts.getPreEmitDiagnostics(program).filter((d) => own(d) && isReported(d));
  const { modules, diagnostics } = emit(program, outDir, stats);
  const all = [...checked, ...diagnostics.filter(own)].map(toDiagnostic);
  const errors = all.filter((d) => d.category === "error");

  if (errors.length > 0) {
    throw new CompileFailed(errors);
  }

  return { modules, warnings: all.filter((d) => d.category === "warning") };
};
