import luaparse from "luaparse";
import type * as Lua from "luaparse";

declare module "luaparse/lib/ast.js" {
  /** Set when parsing with `ranges: true`; missing from `@types/luaparse`. */
  interface Base<TType extends string> {
    readonly range?: readonly [start: number, end: number] | undefined;
  }
}

interface Binding {
  readonly slot: number;
  readonly fixed?: string | undefined;
  readonly sites: Array<Lua.Identifier>;
}

interface Scope {
  readonly parent: Scope | undefined;
  readonly names: Map<string, Binding>;
  counter: number;
}

const KEYWORDS = new Set(
  "and break do else elseif end false for function goto if in local nil not or repeat return then true until while self _ENV".split(
    " ",
  ),
);

const FIRST = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_";
const REST = `${FIRST}0123456789`;

const nameNumber = (n: number) => {
  let name = FIRST[n % FIRST.length] ?? "";

  for (let rest = Math.floor(n / FIRST.length); rest > 0; rest = Math.floor((rest - 1) / REST.length)) {
    name += REST[(rest - 1) % REST.length] ?? "";
  }

  return name;
};

const open = (parent: Scope | undefined) => {
  const scope: Scope = { parent, names: new Map(), counter: parent?.counter ?? 0 };

  return scope;
};

const lookup = (scope: Scope, name: string) => {
  for (let s: Scope | undefined = scope; s !== undefined; s = s.parent) {
    const binding = s.names.get(name);

    if (binding !== undefined) {
      return binding;
    }
  }

  return undefined;
};

const resolve = (chunk: Lua.Chunk) => {
  const bindings: Array<Binding> = [];
  const globals = new Set<string>();

  const declare = (scope: Scope, name: string, site?: Lua.Identifier, fixed?: string) => {
    const binding: Binding = { slot: scope.counter, fixed, sites: site === undefined ? [] : [site] };

    scope.counter += fixed === undefined ? 1 : 0;

    scope.names.set(name, binding);

    bindings.push(binding);
  };

  const reference = (scope: Scope, id: Lua.Identifier) => {
    const binding = lookup(scope, id.name);

    if (binding === undefined) {
      globals.add(id.name);
    } else {
      binding.sites.push(id);
    }
  };

  const block: (scope: Scope, body: ReadonlyArray<Lua.Statement>) => void = (scope, body) => {
    for (const statement of body) {
      statementIn(scope, statement);
    }
  };

  const fn: (scope: Scope, node: Lua.FunctionDeclaration) => void = (scope, node) => {
    const inner = open(scope);
    const name = node.identifier;

    if (name?.type === "MemberExpression" && name.indexer === ":") {
      declare(inner, "self", undefined, "self");
    }

    for (const parameter of node.parameters) {
      if (parameter.type === "Identifier") {
        declare(inner, parameter.name, parameter);
      }
    }

    block(inner, node.body);
  };

  const expression: (scope: Scope, node: Lua.Expression | Lua.Node) => void = (scope, node) => {
    switch (node.type) {
      case "Identifier": {
        reference(scope, node);

        return;
      }

      case "FunctionDeclaration": {
        fn(scope, node);

        return;
      }

      case "MemberExpression": {
        expression(scope, node.base);

        return;
      }

      case "IndexExpression": {
        expression(scope, node.base);

        expression(scope, node.index);

        return;
      }

      case "CallExpression": {
        expression(scope, node.base);

        for (const argument of node.arguments) {
          expression(scope, argument);
        }

        return;
      }

      case "TableCallExpression":
      case "StringCallExpression": {
        expression(scope, node.base);

        expression(scope, node.type === "TableCallExpression" ? node.arguments : node.argument);

        return;
      }

      case "TableConstructorExpression": {
        for (const field of node.fields) {
          if (field.type === "TableKey") {
            expression(scope, field.key);
          }

          expression(scope, field.value);
        }

        return;
      }

      case "BinaryExpression":
      case "LogicalExpression": {
        expression(scope, node.left);

        expression(scope, node.right);

        return;
      }

      case "UnaryExpression": {
        expression(scope, node.argument);

        return;
      }

      default:
    }
  };

  const statementIn: (scope: Scope, node: Lua.Statement) => void = (scope, node) => {
    switch (node.type) {
      case "LocalStatement": {
        for (const init of node.init) {
          expression(scope, init);
        }

        for (const variable of node.variables) {
          declare(scope, variable.name, variable);
        }

        return;
      }

      case "FunctionDeclaration": {
        const name = node.identifier;

        if (node.isLocal && name?.type === "Identifier") {
          declare(scope, name.name, name);
        } else if (name !== null) {
          expression(scope, name);
        }

        fn(scope, node);

        return;
      }

      case "AssignmentStatement": {
        for (const node2 of [...node.init, ...node.variables]) {
          expression(scope, node2);
        }

        return;
      }

      case "CallStatement": {
        expression(scope, node.expression);

        return;
      }

      case "ReturnStatement": {
        for (const argument of node.arguments) {
          expression(scope, argument);
        }

        return;
      }

      case "DoStatement": {
        block(open(scope), node.body);

        return;
      }

      case "WhileStatement": {
        expression(scope, node.condition);

        block(open(scope), node.body);

        return;
      }

      case "RepeatStatement": {
        const inner = open(scope);

        block(inner, node.body);

        expression(inner, node.condition);

        return;
      }

      case "IfStatement": {
        for (const clause of node.clauses) {
          if (clause.type !== "ElseClause") {
            expression(scope, clause.condition);
          }

          block(open(scope), clause.body);
        }

        return;
      }

      case "ForNumericStatement": {
        expression(scope, node.start);

        expression(scope, node.end);

        if (node.step !== null) {
          expression(scope, node.step);
        }

        const inner = open(scope);

        declare(inner, node.variable.name, node.variable);

        block(inner, node.body);

        return;
      }

      case "ForGenericStatement": {
        for (const iterator of node.iterators) {
          expression(scope, iterator);
        }

        const inner = open(scope);

        for (const variable of node.variables) {
          declare(inner, variable.name, variable);
        }

        block(inner, node.body);

        return;
      }

      default:
    }
  };

  block(open(undefined), chunk.body);

  return { bindings, globals };
};

/**
 * Renames every local variable in a Lua 5.2 chunk to the shortest name free at its position.
 * Globals, fields and labels keep their names. Locals get slots counted from their enclosing
 * scope's, so a renamed local never shadows one still in scope, and names that are globals
 * anywhere in the chunk are skipped.
 */
export const renameLocals = (code: string) => {
  const chunk = luaparse.parse(code, { luaVersion: "5.2", ranges: true, scope: false, comments: false });
  const { bindings, globals } = resolve(chunk);
  const names: Array<string> = [];
  let generated = 0;

  const nameAt = (slot: number) => {
    while (names.length <= slot) {
      const candidate = nameNumber(generated);

      generated += 1;

      if (!KEYWORDS.has(candidate) && !globals.has(candidate)) {
        names.push(candidate);
      }
    }

    return names[slot] ?? "";
  };

  const edits = bindings
    .flatMap((binding) =>
      binding.sites.map((site) => ({ site, name: binding.fixed ?? nameAt(binding.slot) })),
    )
    .map(({ site, name }) => ({ start: site.range?.[0] ?? 0, end: site.range?.[1] ?? 0, name }))
    .toSorted((a, b) => a.start - b.start);

  const out: Array<string> = [];
  let at = 0;

  for (const { start, end, name } of edits) {
    out.push(code.slice(at, start), name);

    at = end;
  }

  out.push(code.slice(at));

  return out.join("");
};
