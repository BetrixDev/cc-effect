// Source pre-pass over the copied effect sources, for rewrites that must happen before type-checking:
// - Big modules: add `export` to private top-level declarations, so TSTL emits ____exports fields
//   instead of locals (Lua's 200-local limit; TSTL decides export status from checker symbols).
// - `IArguments` -> `ReadonlyArray<any>`, so TSTL indexes it as a 1-based array.
const ts = require("typescript"), fs = require("fs"), path = require("path");

const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".ts") ? [path.join(d, e.name)] : []);

const isExported = (s) =>
  s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DeclareKeyword);

const importBindings = (sf) =>
  sf.statements.filter(ts.isImportDeclaration).reduce((n, i) => {
    const c = i.importClause;
    if (!c || c.isTypeOnly) return n;
    const named = c.namedBindings ? (ts.isNamespaceImport(c.namedBindings) ? 1 : c.namedBindings.elements.length) : 0;
    return n + (c.name ? 1 : 0) + named;
  }, 0);

// Some modules import their own package by name ("effect/Cause"), which would resolve to the
// installed dist build; point them at the source copy instead.
const root = path.resolve(process.argv[2]);
const selfImport = (file) => (_, sub) => {
  const target = path.join(root, sub ?? "index");
  const resolved = fs.existsSync(`${target}.ts`) ? `${target}.ts` : path.join(target, "index.ts");
  const rel = path.relative(path.dirname(file), resolved).replaceAll("\\", "/");
  return `from "${rel.startsWith(".") ? rel : `./${rel}`}"`;
};

let exportedIn = 0;
for (const file of walk(root)) {
  let text = fs.readFileSync(file, "utf8")
    .replace(/\bIArguments\b/g, "ReadonlyArray<any>")
    .replace(/from "effect(?:\/([^"]+))?"/g, selfImport(file));
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true);
  const priv = sf.statements.filter((s) =>
    (ts.isVariableStatement(s) || (ts.isFunctionDeclaration(s) && s.body) || ts.isClassDeclaration(s)) && !isExported(s));
  if (priv.length + importBindings(sf) > 90) {
    for (const s of [...priv].reverse()) {
      const at = s.getStart(sf);
      text = text.slice(0, at) + "export " + text.slice(at);
    }
    exportedIn++;
  }
  fs.writeFileSync(file, text);
}
console.log(`[prepass] exported private bindings in ${exportedIn} big modules`);
