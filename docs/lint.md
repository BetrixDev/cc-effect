# Lint policy

`oxlint.config.ts` layers three presets, with later layers winning:

1. `@cloudflare/oxlint-config`: strict TS/JS rules, type-aware (`no-unsafe-*`, `no-floating-promises`, ...).
2. `@effect/tsgo` `strict`: every Effect language-service diagnostic as an error.
3. `@interfere/landmines` `all`: test-quality, structure and repo-hygiene rules. Every rule is raised
   to `error` (the preset ships some as `warn`).

`options.typeCheck` is on, so `bun run lint` also reports TypeScript compiler errors.

## Exceptions

| Rule / setting                                                  | Why                                                                                                                   |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `effecttsgo/unstable-api-usage`: off                            | Effect v4 marks its whole CLI/HTTP/platform surface (and `@effect/vitest`) unstable. We pin `effect` exactly instead. |
| `import/no-namespace`: off                                      | Effect's idiomatic style is `import * as Effect from "effect/Effect"`, which also keeps it tree-shakeable.            |
| `typescript/explicit-module-boundary-types`: off                | Conflicts with `landmines/no-explicit-return-types`; contracts are pinned with type arguments or `satisfies`.         |
| `packages/runtime/src/internal/**`: unsafe casts allowed        | The interpreter erases types internally (ops hold `unknown`); the public API stays typed.                             |
| Lua-target packages: no Node/browser env                        | Only CC globals (from `@jackmacwindows/*` types) exist there.                                                         |
| `alchemy.run.ts`: `no-console` off                              | Deploy script output.                                                                                                 |
| `spikes/**`: not linted or formatted                            | Throwaway experiments (CJS build scripts, Lua shims); code that graduates moves into a package and meets the rules.   |
| `Session.ts`: `effecttsgo/return-effect-in-gen` disabled inline | Alchemy's two-phase Durable Object returns the per-instance Effect on purpose.                                        |

## Tool constraints

- oxlint is pinned to `1.95.0`: `@effect/tsgo` 0.74 can patch only 1.93–1.95.
- `tsrs` must not be installed: oxlint prefers it over the Effect-patched `tsgolint`, and the
  `effecttsgo/*` rules then fail to load.
- `landmines/no-comments` allows TSDoc on exported symbols, single-line `WARNING:` comments for
  recurring footguns, and directives. Rationale lives in `docs/`.
