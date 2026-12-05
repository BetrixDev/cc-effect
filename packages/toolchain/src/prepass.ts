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

const SCHEMA_AST_COPY =
  "function copy<A extends AST>(ast: A, changes: Partial<AST>): A {\n  return Object.assign(Object.create(Object.getPrototypeOf(ast)), ast, changes) as A\n}";

const ACCEPTS_UNDEFINED = `function acceptsUndefined(ast: AST): boolean {
  switch (ast._tag) {
    case "Undefined":
    case "Void":
    case "Unknown":
    case "Any":
      return true
    case "Union":
      return ast.types.some(acceptsUndefined)
    default:
      return false
  }
}

function absentAs(type: AST): unknown {
  return !isOptional(type) && (acceptsUndefined(type) || acceptsUndefined(toEncoded(type)))
    ? undefined
    : InternalParser.missing
}`;

/**
 * In `SchemaAST`, every value of an object literal passed to `copy`/`copyBody` becomes
 * `value ?? clearedField`, and `copy` deletes the fields set to that marker, so a change to
 * `undefined` removes the field instead of vanishing from the Lua table.
 */
export const clearCopiedUndefined = (text: string, file: string) => {
  if (!text.includes(SCHEMA_AST_COPY)) {
    return text;
  }

  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true);
  const edits: Array<{ readonly start: number; readonly end: number; readonly text: string }> = [];

  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "copy" || node.expression.text === "copyBody") &&
      node.arguments[1] !== undefined &&
      ts.isObjectLiteralExpression(node.arguments[1])
    ) {
      for (const property of node.arguments[1].properties) {
        if (ts.isPropertyAssignment(property)) {
          const value = property.initializer;

          edits.push({
            start: value.getStart(sf),
            end: value.end,
            text: `(${value.getText(sf)}) ?? clearedField`,
          });
        } else if (ts.isShorthandPropertyAssignment(property)) {
          const name = property.name.text;

          edits.push({
            start: property.getStart(sf),
            end: property.end,
            text: `${name}: ${name} ?? clearedField`,
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  let out = text;

  for (const edit of edits.toSorted((a, b) => b.start - a.start)) {
    out = `${out.slice(0, edit.start)}${edit.text}${out.slice(edit.end)}`;
  }

  return out.replace(
    SCHEMA_AST_COPY,
    [
      "const clearedField: any = { clearedField: true }",
      "function copy<A extends AST>(ast: A, changes: Partial<AST>): A {",
      "  const out: any = Object.assign(Object.create(Object.getPrototypeOf(ast)), ast, changes)",
      "  for (const key of Object.keys(changes)) if ((changes as any)[key] === clearedField) delete out[key]",
      "  return out as A",
      "}",
    ].join("\n"),
  );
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
 * - A class's first static field initialized from `this` (`static annotation = this.context(true)`,
 *   `effect/rpc`'s `ClientAbort`) names the class instead: TSTL emits that `this` as a global `self`,
 *   which is nil, so the module failed as it loaded.
 * - `SchemaAST`'s `copy(ast, { encoding: undefined })` clears the field, as `Object.assign` does in
 *   JS: in Lua `{ encoding = nil }` is empty, so the encoding stayed and `flip` recursed forever
 *   (encoding any RPC message overflowed the stack). See {@link clearCopiedUndefined}.
 * - `SchemaAST`'s struct parser reads an absent required key as `undefined` when the field's type
 *   accepts it: `{ value: undefined }` is `{}` in Lua, so `Exit.void` failed `Schema.Exit(Schema.Void)`
 *   with a missing key (a stream RPC's final Exit never left the server).
 * - `SchemaIssue`'s message lookup tells issues apart by `"ast" in issue`, not
 *   `"annotations" in issue`: an issue's `annotations` is often `undefined`, so absent in Lua.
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
    .replaceAll(/(\bclass (\w+)\b[^{]*\{\s*static \w+ = )this\./gu, "$1$2.")
    .replaceAll(
      /\b(\w+)\.loaded\?\.\(([^()]*)\)/gu,
      "{ const loadedRun = $1.loaded; if (loadedRun !== undefined) loadedRun($2) }",
    );

  const normalized = file.replaceAll("\\", "/");

  if (normalized.endsWith("/SchemaAST.ts")) {
    out = clearCopiedUndefined(out, file)
      .replace(
        "      return p.parser(InternalParser.missing, s.options)",
        "      return p.parser(absentAs(p.type), s.options)",
      )
      .replace(
        "          const value = hasKey ? record[name] : InternalParser.missing",
        "          const value = hasKey ? record[name] : absentAs(property.type)",
      );

    out = `${out}\n${ACCEPTS_UNDEFINED}\n`;
  }

  if (normalized.endsWith("/SchemaIssue.ts")) {
    out = out.replace('    : "annotations" in issue\n', '    : !("ast" in issue)\n');
  }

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
