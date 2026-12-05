/** `Object.create(...)` and friends: static calls rewritten to `__P.<Class>_<method>` shims. */
export const SHIM_STATIC = new Map<string, ReadonlySet<string>>([
  [
    "Object",
    new Set([
      "create",
      "hasOwn",
      "is",
      "freeze",
      "getPrototypeOf",
      "setPrototypeOf",
      "defineProperties",
      "isExtensible",
      "getOwnPropertySymbols",
      "getOwnPropertyNames",
    ]),
  ],
  ["Math", new Set(["imul", "clz32"])],
  ["Number", new Set(["isSafeInteger"])],
  ["String", new Set(["fromCodePoint"])],
]);

/** String methods TSTL lacks or gets wrong, rewritten to `__P.str_<method>` on string-typed receivers. */
export const STRING_METHODS = new Set([
  "match",
  "matchAll",
  "search",
  "lastIndexOf",
  "codePointAt",
  "at",
  "normalize",
  "localeCompare",
  "toLocaleUpperCase",
  "toLocaleLowerCase",
]);

/** `fn.call` / `apply` / `bind` on untyped callables, rewritten to `__P.fn_<method>`. */
export const DYNAMIC_CALLS = new Set(["call", "apply", "bind"]);

/** `Array.prototype.<method>.call(x, ...)`, which TSTL leaves nil, rewritten to `__P.Array_<method>`. */
export const ARRAY_PROTOTYPE_CALLS = new Set(["slice"]);

/** Array and string methods called on `any`-typed values, rewritten to `__P.anyCall` (a runtime check). */
export const ANY_METHODS = new Set([
  "push",
  "pop",
  "shift",
  "unshift",
  "slice",
  "splice",
  "concat",
  "join",
  "indexOf",
  "includes",
  "map",
  "filter",
  "forEach",
  "reduce",
  "some",
  "every",
  "find",
  "findIndex",
  "sort",
  "reverse",
  "flat",
  "flatMap",
  "at",
  "startsWith",
  "endsWith",
  "trim",
]);
