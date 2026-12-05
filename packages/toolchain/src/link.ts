import { minifyLua } from "./minify.ts";
import { renameLocals } from "./rename.ts";
import { shake } from "./shake.ts";

const LUALIB = "lualib_bundle";

const LUALIB_LOCAL =
  /^local (?:__TS__\w+|Error|RangeError|ReferenceError|SyntaxError|TypeError|URIError|Map|Set|WeakMap|WeakSet|Symbol|Promise) = ____lualib\.\w+\r?\n/gmu;

const REQUIRE = /require\("([^"]+)"\)/gu;

const LAZY_LOADER = `local __preload, __required, __loaded, __require = {}, {}, {}, require
local function require(name)
  local m = __required[name]
  if m ~= nil then return m end
  local load = __preload[name]
  if load == nil then return __require(name) end
  m = load(name)
  if m == nil then m = true end
  __required[name] = m
  return m
end
function __lazy(name, body, eager)
  __preload[name] = function()
    local function get() local m = __loaded[name]; if m == nil then m = body(); __loaded[name] = m end; return m end
    local proxy = setmetatable({}, { __index = function(_, k) return get()[k] end, __newindex = function(_, k, v) get()[k] = v end, __pairs = function() return next, get(), nil end })
    if eager then __required[name] = proxy; get() end
    return proxy
  end
end
`;

const REGISTERS = /^(?!__P\b|____exports\b)[A-Za-z_]\w*[:.]\w+\(/mu;

const PUBLISH_LUALIB =
  'do local l = require("lualib_bundle"); for k, v in pairs(l) do if type(k) == "string" and k:find("^__TS__") then _G[k] = v end end end\n';

/** The Lua sources linked around the program, from the package's `lua/` folder. */
export interface Runtime {
  readonly prelude: string;
  readonly postlualib: string;
  readonly regex: string;
}

/** A `require` that names a module neither the program nor the library provides. */
export class UnresolvedModule extends Error {
  readonly module: string;
  readonly requiredBy: string;

  constructor(module: string, requiredBy: string) {
    super(`Cannot find Lua module "${module}" (required by "${requiredBy}")`);

    this.name = "UnresolvedModule";
    this.module = module;
    this.requiredBy = requiredBy;
  }
}

/**
 * Maps `require` names to module names for the given libraries (package name -> module prefix):
 * `"effect"` -> `effect.index`, `"effect/Stream"` -> `effect.Stream`. Other names are unchanged.
 */
export const moduleResolver = (libraries: ReadonlyMap<string, string>) => (name: string) => {
  for (const [packageName, prefix] of libraries) {
    if (name === packageName) {
      return `${prefix}.index`;
    }

    if (name.startsWith(`${packageName}/`)) {
      return `${prefix}.${name.slice(packageName.length + 1).replaceAll("/", ".")}`;
    }
  }

  return name;
};

const prepare = (module: string, source: string, resolveModule: (name: string) => string) =>
  module === LUALIB
    ? source
    : source
        .replaceAll(
          "local __arguments = {...}",
          'local __arguments = {...}; __arguments.length = select("#", ...)',
        )
        .replaceAll(LUALIB_LOCAL, "")
        .replaceAll(REQUIRE, (_match, name: string) => `require(${JSON.stringify(resolveModule(name))})`);

/**
 * Links compiled Lua modules into one file, following `require` from `entry`. The bundle keeps its
 * modules in its own table, not the loader's `package`, so running it again (as the dev agent does
 * on every push) starts from fresh modules. Modules run lazily:
 * `require` returns a proxy and a module's body runs on first field access, so the parts of a
 * library the program never touches cost load time but no execution. A module whose top level
 * calls into another module (a registration, like `effect/ui`'s `subscriptions.load(sync)`) runs
 * when it is required, as an import would. The event loop runs after the
 * entry module.
 */
export const link = (options: {
  readonly entry: string;
  readonly load: (module: string) => string | undefined;
  readonly resolve: (name: string) => string;
  readonly runtime: Runtime;
  readonly shakeable?: ((module: string) => boolean) | undefined;
}) => {
  const sources = new Map<string, string>();
  const order: Array<string> = [];
  const pending: Array<readonly [module: string, requiredBy: string]> = [[options.entry, "<entry>"]];

  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [module, requiredBy] = next;

    if (sources.has(module)) {
      continue;
    }

    const raw = options.load(module);

    if (raw === undefined) {
      throw new UnresolvedModule(module, requiredBy);
    }

    const source = prepare(module, raw, options.resolve);

    sources.set(module, source);

    order.push(module);

    const required = [...source.matchAll(REQUIRE)].map((m) => m[1] ?? "");

    for (const dependency of required.toReversed()) {
      pending.push([dependency, module]);
    }
  }

  const lualib = sources.has(LUALIB) ? undefined : options.load(LUALIB);

  if (lualib !== undefined) {
    sources.set(LUALIB, lualib);

    order.unshift(LUALIB);
  }

  const linked = options.shakeable === undefined ? sources : shake(sources, options.entry, options.shakeable);
  const modules = order.filter((m) => linked.has(m) || m === LUALIB);
  const body = (module: string) => `function(...)\n${linked.get(module) ?? sources.get(module) ?? ""}\nend`;
  const parts = [LAZY_LOADER, options.runtime.prelude];

  for (const module of modules.filter((m) => m !== options.entry)) {
    parts.push(
      module === LUALIB
        ? `__preload[${JSON.stringify(module)}] = ${body(module)}\n`
        : `__lazy(${JSON.stringify(module)}, ${body(module)}${REGISTERS.test(linked.get(module) ?? "") ? ", true" : ""})\n`,
    );
  }

  parts.push(
    options.runtime.postlualib,
    options.runtime.regex,
    PUBLISH_LUALIB,
    `;(${body(options.entry)})(...)\n__P.runLoop()\n`,
  );

  return { code: minifyLua(renameLocals(parts.join("\n"))), modules };
};
