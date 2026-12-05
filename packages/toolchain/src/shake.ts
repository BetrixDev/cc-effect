import luaparse from "luaparse";
import type * as Lua from "luaparse";

const EXPORTS = "____exports";
const ALL = "*";

type Ref =
  | { readonly kind: "local"; readonly name: string }
  | { readonly kind: "export"; readonly field: string }
  | { readonly kind: "module"; readonly module: string; readonly field: string };

interface Statement {
  readonly start: number;
  readonly end: number;
  readonly root: boolean;
  readonly owners: ReadonlyArray<string>;
  readonly refs: ReadonlyArray<Ref>;
  readonly requires: string | undefined;
  readonly reexports: string | undefined;
}

interface ParsedModule {
  readonly statements: ReadonlyArray<Statement>;
  readonly owned: ReadonlyMap<string, ReadonlyArray<number>>;
}

const requiredModule = (node: Lua.Expression | undefined) =>
  node?.type === "CallExpression" &&
  node.base.type === "Identifier" &&
  node.base.name === "require" &&
  node.arguments[0]?.type === "StringLiteral"
    ? node.arguments[0].raw.slice(1, -1)
    : undefined;

const rootOf = (node: Lua.Expression) => {
  let current = node;
  let field: string | undefined;

  while (current.type === "MemberExpression" || current.type === "IndexExpression") {
    if (current.type === "MemberExpression") {
      field = current.identifier.name;
    } else {
      field = current.index.type === "StringLiteral" ? current.index.raw.slice(1, -1) : ALL;
    }

    current = current.base;
  }

  return current.type === "Identifier" ? { name: current.name, field } : undefined;
};

const STAR_LOCAL = "____export";

/**
 * The module an `export * from "m"` re-exports, as TSTL emits it: a `do` block requiring `m` into
 * `____export`, then copying its fields into `____exports`.
 */
const reexportedModule = (statement: Lua.Statement) => {
  if (statement.type !== "DoStatement" || statement.body.length !== 2) {
    return undefined;
  }

  const [local, loop] = statement.body;

  return local?.type === "LocalStatement" &&
    local.variables.length === 1 &&
    local.variables[0]?.name === STAR_LOCAL &&
    loop?.type === "ForGenericStatement"
    ? requiredModule(local.init[0])
    : undefined;
};

const isNode = (value: unknown): value is Lua.Node =>
  typeof value === "object" && value !== null && "type" in value;

const ownerKey = (node: Lua.Expression, locals: ReadonlySet<string>) => {
  const root = rootOf(node);

  if (root === undefined) {
    return undefined;
  }

  if (root.name === EXPORTS) {
    return root.field === undefined || root.field === ALL ? undefined : `export:${root.field}`;
  }

  return locals.has(root.name) ? `local:${root.name}` : undefined;
};

const parseModule = (source: string) => {
  const chunk = luaparse.parse(source, { luaVersion: "5.2", ranges: true, comments: false });
  const locals = new Set<string>();
  const requireLocals = new Map<string, string>();

  for (const statement of chunk.body) {
    if (statement.type === "LocalStatement") {
      for (const [i, variable] of statement.variables.entries()) {
        locals.add(variable.name);

        const module = requiredModule(statement.init[i]);

        if (module !== undefined) {
          requireLocals.set(variable.name, module);
        }
      }
    } else if (
      statement.type === "FunctionDeclaration" &&
      statement.isLocal &&
      statement.identifier?.type === "Identifier"
    ) {
      locals.add(statement.identifier.name);
    }
  }

  const named = (name: string, field: string, refs: Array<Ref>) => {
    const module = requireLocals.get(name);

    if (name === EXPORTS) {
      refs.push({ kind: "export", field });
    } else if (module !== undefined) {
      refs.push({ kind: "local", name }, { kind: "module", module, field });
    } else if (locals.has(name)) {
      refs.push({ kind: "local", name });
    }
  };

  const collect: (node: unknown, refs: Array<Ref>) => void = (node, refs) => {
    if (Array.isArray(node)) {
      for (const child of node) {
        collect(child, refs);
      }

      return;
    }

    if (!isNode(node)) {
      return;
    }

    const module = node.type === "CallExpression" ? requiredModule(node) : undefined;

    if (module !== undefined) {
      refs.push({ kind: "module", module, field: ALL });

      return;
    }

    switch (node.type) {
      case "Identifier": {
        named(node.name, ALL, refs);

        return;
      }

      case "MemberExpression": {
        if (node.base.type === "Identifier") {
          named(node.base.name, node.identifier.name, refs);
        } else {
          collect(node.base, refs);
        }

        return;
      }

      case "IndexExpression": {
        if (node.base.type === "Identifier" && node.index.type === "StringLiteral") {
          named(node.base.name, node.index.raw.slice(1, -1), refs);
        } else {
          collect(node.base, refs);

          collect(node.index, refs);
        }

        return;
      }

      case "TableKeyString": {
        collect(node.value, refs);

        return;
      }

      case "LabelStatement":
      case "GotoStatement": {
        return;
      }

      default: {
        for (const [key, value] of Object.entries(node)) {
          if (key !== "type" && key !== "range" && key !== "loc") {
            collect(value, refs);
          }
        }
      }
    }
  };

  const describe = (statement: Lua.Statement) => {
    const reexports = reexportedModule(statement);

    if (reexports !== undefined) {
      const reexport: Statement = {
        start: statement.range?.[0] ?? 0,
        end: statement.range?.[1] ?? 0,
        root: false,
        owners: [`reexport:${reexports}`],
        refs: [],
        requires: undefined,
        reexports,
      };

      return reexport;
    }

    const refs: Array<Ref> = [];
    let owners: ReadonlyArray<string | undefined> = [];
    let requires: string | undefined;

    switch (statement.type) {
      case "LocalStatement": {
        const isExportsTable = statement.variables.some((v) => v.name === EXPORTS);

        const alias =
          statement.init.length === 1 && statement.init[0] !== undefined
            ? ownerKey(statement.init[0], new Set())
            : undefined;

        owners = isExportsTable
          ? []
          : [...statement.variables.map((v) => `local:${v.name}`), ...(alias === undefined ? [] : [alias])];

        requires = statement.init.length === 1 ? requiredModule(statement.init[0]) : undefined;

        if (requires === undefined) {
          collect(statement.init, refs);
        }

        break;
      }

      case "FunctionDeclaration": {
        const name = statement.identifier;

        owners = [name === null ? undefined : ownerKey(name, locals)];

        collect(statement.body, refs);

        collect(statement.parameters, refs);

        break;
      }

      case "AssignmentStatement": {
        owners = statement.variables.map((v) => ownerKey(v, locals));

        collect(statement, refs);

        break;
      }

      case "CallStatement": {
        const call = statement.expression;
        const callee = rootOf(call.base);
        const first = call.type === "CallExpression" ? call.arguments[0] : undefined;
        const calleeIsGlobal = callee !== undefined && !locals.has(callee.name) && callee.name !== EXPORTS;

        owners = [calleeIsGlobal && first !== undefined ? ownerKey(first, locals) : undefined];

        collect(statement, refs);

        break;
      }

      case "ReturnStatement": {
        const returnsExports =
          statement.arguments.length === 1 &&
          statement.arguments[0]?.type === "Identifier" &&
          statement.arguments[0].name === EXPORTS;

        if (!returnsExports) {
          collect(statement, refs);
        }

        break;
      }

      default: {
        collect(statement, refs);
      }
    }

    const isExportsTable = statement.type === "LocalStatement" && owners.length === 0;
    const root = isExportsTable || owners.length === 0 || owners.some((o) => o === undefined);

    const described: Statement = {
      start: statement.range?.[0] ?? 0,
      end: statement.range?.[1] ?? 0,
      root,
      owners: owners.filter((o) => o !== undefined),
      refs,
      requires,
      reexports: undefined,
    };

    return described;
  };

  const statements = chunk.body.map(describe);
  const owned = new Map<string, Array<number>>();

  for (const [i, statement] of statements.entries()) {
    for (const owner of statement.owners) {
      owned.set(owner, [...(owned.get(owner) ?? []), i]);
    }
  }

  const parsed: ParsedModule = { statements, owned };

  return parsed;
};

/**
 * Removes top-level statements of library modules that nothing reaches. Starting from `entry`, a
 * statement is kept if it has effects of its own (anything but a declaration, or an assignment or
 * class-setup call on a declaration), or if it declares or sets up something a kept statement
 * refers to: a local of its module, a field of its module's `____exports`, or a field of another
 * module through `local M = require("m")`. A field a module doesn't set itself is looked for in the
 * modules it re-exports (`export * from "m"`). Any other use of a module table keeps all of it.
 * Modules `shakeable` rejects (the program's own) keep every statement.
 */
export const shake = (
  sources: ReadonlyMap<string, string>,
  entry: string,
  shakeable: (module: string) => boolean,
) => {
  const parsed = new Map<string, ParsedModule>();
  const live = new Map<string, Set<number>>();
  const queue: Array<readonly [module: string, statement: number]> = [];

  const moduleOf = (module: string) => {
    let found = parsed.get(module);
    const source = sources.get(module);

    if (found === undefined && source !== undefined) {
      const module_ = parseModule(source);

      found = shakeable(module)
        ? module_
        : {
            statements: module_.statements.map((statement) => ({
              ...statement,
              root: true,
              refs:
                statement.reexports === undefined
                  ? statement.refs
                  : [{ kind: "module" as const, module: statement.reexports, field: ALL }],
            })),
            owned: module_.owned,
          };

      parsed.set(module, found);
    }

    return found;
  };

  const provides = (module: string, key: string, seen: ReadonlySet<string> = new Set()): boolean => {
    const found = moduleOf(module);

    return (
      found !== undefined &&
      !seen.has(module) &&
      (found.owned.has(key) ||
        found.statements.some(
          (statement) =>
            statement.reexports !== undefined && provides(statement.reexports, key, new Set([...seen, module])),
        ))
    );
  };

  const mark = (module: string, index: number) => {
    const marked = live.get(module) ?? new Set<number>();

    if (!marked.has(index)) {
      marked.add(index);

      live.set(module, marked);

      queue.push([module, index]);
    }
  };

  const reach = (module: string, key?: string) => {
    const found = moduleOf(module);

    if (found === undefined) {
      return;
    }

    if (!live.has(module)) {
      live.set(module, new Set());

      for (const [i, statement] of found.statements.entries()) {
        if (statement.root) {
          mark(module, i);
        }
      }
    }

    const reexports = [...found.statements.entries()].filter(([, statement]) => statement.reexports !== undefined);

    if (key === `export:${ALL}`) {
      for (const i of found.statements.keys()) {
        mark(module, i);
      }

      for (const [, statement] of reexports) {
        reach(statement.reexports ?? "", key);
      }
    } else if (key !== undefined) {
      const owned = found.owned.get(key);

      for (const i of owned ?? []) {
        mark(module, i);
      }

      if (owned === undefined && key.startsWith("export:")) {
        for (const [i, statement] of reexports) {
          if (statement.reexports !== undefined && provides(statement.reexports, key)) {
            mark(module, i);

            reach(statement.reexports, key);
          }
        }
      }
    }
  };

  reach(entry);

  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const [module, index] = next;
    const statement = parsed.get(module)?.statements[index];

    for (const owner of statement?.owners ?? []) {
      reach(module, owner);
    }

    if (statement?.requires !== undefined) {
      reach(statement.requires);
    }

    for (const ref of statement?.refs ?? []) {
      if (ref.kind === "local") {
        reach(module, `local:${ref.name}`);
      } else if (ref.kind === "export") {
        reach(module, `export:${ref.field}`);
      } else {
        reach(ref.module, `export:${ref.field}`);
      }
    }
  }

  const shaken = new Map<string, string>();

  for (const [module, kept] of live) {
    const source = sources.get(module) ?? "";
    const statements = parsed.get(module)?.statements ?? [];

    shaken.set(
      module,
      shakeable(module)
        ? statements
            .filter((_, i) => kept.has(i))
            .map((s) => source.slice(s.start, s.end))
            .join(";\n")
        : source,
    );
  }

  return shaken;
};
