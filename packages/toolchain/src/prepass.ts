import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import ts from "typescript";

const MAX_PRIVATE_BINDINGS = 90;

const isExportedOrDeclared = (s: ts.Statement) =>
  ts.canHaveModifiers(s) &&
  (ts
    .getModifiers(s)
    ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DeclareKeyword) ??
    false);

const isPrivateBinding = (s: ts.Statement) =>
  (ts.isVariableStatement(s) ||
    (ts.isFunctionDeclaration(s) && s.body !== undefined) ||
    ts.isClassDeclaration(s)) &&
  !isExportedOrDeclared(s);

const importBindingCount = (sf: ts.SourceFile) =>
  sf.statements.filter(ts.isImportDeclaration).reduce((n, i) => {
    const clause = i.importClause;

    if (clause === undefined || clause.isTypeOnly) {
      return n;
    }

    const named = clause.namedBindings;
    const namedCount = named === undefined ? 0 : ts.isNamespaceImport(named) ? 1 : named.elements.length;

    return n + (clause.name === undefined ? 0 : 1) + namedCount;
  }, 0);

const SUBPATH_IMPORTS = new Map([
  ["#ui/dev", "ui/internal/devOff"],
  ["#ui/hot", "ui/html/internal/hotOff"],
]);

const selfImportTarget = (root: string, file: string, subpath: string | undefined) => {
  const target = join(root, subpath ?? "index");

  const resolved =
    subpath === undefined || existsSync(`${target}.ts`) ? `${target}.ts` : join(target, "index.ts");

  const rel = relative(dirname(file), resolved).replaceAll("\\", "/");

  return rel.startsWith(".") ? rel : `./${rel}`;
};

/**
 * Source-level rewrites of one `effect` module, for what must happen before type-checking:
 * - `IArguments` becomes `ReadonlyArray<any>`, so TSTL indexes `arguments` as a 1-based array.
 * - Imports of the package by its own name (`"effect/Cause"`) point at the source copy.
 * - Its subpath imports (`"#ui/dev"`, `"#ui/hot"`) point at their production modules.
 * - `MutableList` no longer clears a taken slot (`array[offset] = undefined`): in Lua that leaves a
 *   hole, `#array` shrinks, and the next append overwrites a slot behind the read offset, so a
 *   Queue loses every message after its first waiting take. The bucket is released when emptied.
 * - `Stream.tick` emits `true` rather than `undefined`: a Lua table can't hold `nil`, so its chunk
 *   `[undefined]` was empty and the stream never emitted.
 * - `effect/ui`'s optional calls of another module's `export let loaded` (`subscriptionCore.loaded?.(inst)`)
 *   read it into a local first: TSTL emits that call on the calling module's own exports, so
 *   subscriptions and head entries never ran.
 * - In modules with more than 90 private top-level bindings, those get `export`, so TSTL emits
 *   them as fields instead of locals (Lua allows 200 locals per function; TSTL decides from symbols).
 */
export const prepareSource = (text: string, file: string, root: string) => {
  let out = text
    .replaceAll(/\bIArguments\b/gu, "ReadonlyArray<any>")
    .replaceAll(
      /from "effect(?:\/([^"]+))?"/gu,
      (_match, subpath: string | undefined) => `from "${selfImportTarget(root, file, subpath)}"`,
    )
    .replaceAll(
      /from "(#ui\/(?:dev|hot))"/gu,
      (_match, name: string) => `from "${selfImportTarget(root, file, SUBPATH_IMPORTS.get(name))}"`,
    )
    .replaceAll(/if \((\w+(?:\.\w+)?)\.mutable\) \1\.array\[\1\.offset\] = undefined as any/gu, "")
    .replaceAll("Arr.of<void>(undefined)", "Arr.of<void>(true as unknown as void)")
    .replaceAll(
      /\b(\w+)\.loaded\?\.\(([^()]*)\)/gu,
      "{ const loadedRun = $1.loaded; if (loadedRun !== undefined) loadedRun($2) }",
    );

  const sf = ts.createSourceFile(file, out, ts.ScriptTarget.ESNext, true);
  const privates = sf.statements.filter(isPrivateBinding);

  if (privates.length + importBindingCount(sf) <= MAX_PRIVATE_BINDINGS) {
    return out;
  }

  for (const statement of privates.toReversed()) {
    const at = statement.getStart(sf);

    out = `${out.slice(0, at)}export ${out.slice(at)}`;
  }

  return out;
};

const walk: (dir: string) => ReadonlyArray<string> = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) {
      return walk(path);
    }

    return entry.name.endsWith(".ts") ? [path] : [];
  });

/** Copies `effect`'s TypeScript source to `dest` and applies {@link prepareSource} to every module. */
export const prepareEffectSource = (src: string, dest: string) => {
  cpSync(src, dest, { recursive: true });

  const files = walk(dest);

  for (const file of files) {
    writeFileSync(file, prepareSource(readFileSync(file, "utf8"), file, dest));
  }

  return files.length;
};
