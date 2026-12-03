/** Where a name exported by `effect`'s index comes from: a whole module, or one member of it. */
export interface IndexExport {
  readonly module: string;
  readonly member?: string | undefined;
}

/** Reads `effect`'s `index.ts`: `export * as X from "./X.ts"` and `export { a, b as c } from "./M.ts"`. */
export const parseIndexExports = (indexSource: string) => {
  const source = indexSource.replaceAll(/\/\*[\s\S]*?\*\//gu, "");
  const exports = new Map<string, IndexExport>();

  for (const [, name = "", path = ""] of source.matchAll(/export \* as (\w+) from "\.\/([^"]+)\.ts"/gu)) {
    exports.set(name, { module: `effect.${path.replaceAll("/", ".")}` });
  }

  for (const [, names = "", path = ""] of source.matchAll(/export \{([^}]*)\} from "\.\/([^"]+)\.ts"/gu)) {
    for (const spec of names
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s !== "")) {
      const [member = "", alias = member] = spec.split(/\s+as\s+/u);

      exports.set(alias, { module: `effect.${path.replaceAll("/", ".")}`, member });
    }
  }

  return exports;
};

const INDEX_IMPORT = /^local (\w+) = require\("effect"\)\r?\n/gmu;

/**
 * Rewrites a program module's `require("effect")` field reads into requires of the modules that
 * define them, so linking follows only what the program uses instead of every module the index
 * re-exports. Left alone when the variable is used other than as `var.Name` with a known name.
 */
export const bypassIndex = (source: string, exports: ReadonlyMap<string, IndexExport>) => {
  let out = source;

  for (const [line, variable = ""] of source.matchAll(INDEX_IMPORT)) {
    const uses = [...out.matchAll(new RegExp(String.raw`\b${variable}\b(\.(\w+))?`, "gu"))].slice(1);
    const resolvable = uses.every(([, access, name = ""]) => access !== undefined && exports.has(name));

    if (!resolvable) {
      continue;
    }

    out = out
      .replace(line, "")
      .replaceAll(new RegExp(String.raw`\b${variable}\.(\w+)`, "gu"), (_match, name: string) => {
        const target = exports.get(name);
        const required = `require(${JSON.stringify(target?.module ?? "effect.index")})`;

        return target?.member === undefined ? required : `${required}.${target.member}`;
      });
  }

  return out;
};
