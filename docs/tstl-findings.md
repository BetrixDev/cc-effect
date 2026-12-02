# TypeScriptToLua findings

Things learned while scaffolding. Each item is enforced or worked around somewhere in the repo.

## 1. `yield*` drops the resumed value (fixed by `@cc-effect/tstl-plugin`)

TSTL lowers `yield* x` to the lualib helper `__TS__DelegatedYield`. When `x` is not itself a
TSTL generator (our Effect objects only implement `[Symbol.iterator]`), the helper calls
`iterator:next()` with no argument. So `const a = yield* effect` is always `nil`, and
`Effect.gen` stops working.

`packages/tstl-plugin` patches the helper in `beforeEmit` so it forwards the value, as JS does.
The plugin throws if TSTL ever changes the helper's shape, so we notice on upgrade.

The patch only looks inside the helper's own body. Other lualib helpers (WeakMap, Map, Set,
Promise.all) contain the same iterator loop, and `require-minimal` may emit them first. An earlier
version patched whichever loop came first, which left `yield*` broken.
Every Lua-target package must list `@cc-effect/tstl-plugin` (`lua.json` loads it).

## 2. Function-typed properties are called as methods (`obj:f(x)`)

TSTL treats `{ f: (a) => B }` as a method and calls it with an implicit `self`, **even with
`noImplicitSelf`**. Arrow functions compiled under `noImplicitSelf` take no `self`, so every
argument shifts by one. The fix is an explicit `this: void` on stored callbacks:

```ts
readonly f: (this: void, a: unknown) => Effect<unknown, unknown, unknown>;
```

TODO: add a lint rule (oxlint JS plugin) that flags function-typed properties without `this` in
Lua-target packages.

## 3. Lua multi-returns need a spread to capture

`table.pack(coroutine.yield(...))` compiles to `table.pack({coroutine.yield(...)})`, which
double-wraps the result. Use `[...coroutine.yield(...)]`, which compiles to `{coroutine.yield(...)}`.

## 4. Workspace Lua packages must be compiled, with an extensionless `tstl` export

TSTL resolves non-relative imports as _Lua_ packages (`.lua` next to `.d.ts`). It appends
`.lua` to the `exports` target, so:

```json
"exports": { ".": { "types": "./dist/index.d.ts", "tstl": "./dist/index" } }
```

## 5. TypeScript versions

TSTL 1.37 pins `typescript@6.0.2` as a peer dependency, while `@effect/tsgo` needs TS 7. The
`bunfig.toml` isolated linker gives each Lua package its own TS 6 for `tstl`, and type-checking
(`tsc`, editor, oxlint) runs on the patched TS 7.

## Open issues

- **The runtime is bundled twice** (once for the example, once nested under `@cc-effect/cc`) because
  the isolated linker gives each package its own path. That costs about 5 KB now and will grow.
  Fix by pointing `luaBundle` resolution at a single copy, or by making `cc` declare `runtime` as
  a peer dependency.
- **Real `effect` on TSTL** works in a spike, with a source transformer and Lua shims. See
  `spikes/effect-on-cobalt/README.md`, which also lists the silent miscompiles TSTL makes on
  Effect's code.
