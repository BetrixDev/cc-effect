import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { CompileFailed } from "./diagnostics.ts";
import { effectVersion } from "./library.ts";
import { packageJsonOf, projectRootOf, readPackageJson } from "./packages.ts";
import { checkedEmit, compilerOptions, languageExtensions, readTsconfig, toModuleName } from "./tstl.ts";
import type { TransformStats } from "./transform.ts";

/**
 * Type-checks and compiles a program (its entry file and the local files it imports) to Lua modules
 * in memory. Imports of `effect` and of `external` packages are left for the linker. Throws
 * `CompileFailed` on type errors, or code TSTL can't compile, in the program's own files.
 */
export const compileProgram = (entry: string, external: ReadonlyArray<string> = []) => {
  const entryFile = resolve(entry);
  const root = projectRootOf(entryFile);
  const effectPackageJson = packageJsonOf("effect", dirname(entryFile));
  const programEffect = effectPackageJson === undefined ? "none" : readPackageJson(effectPackageJson).version;

  if (programEffect !== effectVersion) {
    throw new CompileFailed([
      {
        category: "error",
        text: `${entryFile}: the program uses effect ${programEffect ?? "unknown"}; the toolchain compiles effect ${effectVersion}`,
      },
    ]);
  }

  const outDir = join(root, ".cc-effect", "out");

  const program = ts.createProgram({
    rootNames: [entryFile, languageExtensions],
    options: compilerOptions(root, outDir, ["effect", ...external], readTsconfig(root)),
  });

  const stats: TransformStats = {};
  const { modules, warnings } = checkedEmit(program, outDir, stats);

  return { root, entryModule: toModuleName(relative(root, entryFile)), modules, warnings, stats };
};
