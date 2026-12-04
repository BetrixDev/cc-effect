# cc-tweaked-effect

Write [CC: Tweaked](https://tweaked.cc/) programs in TypeScript with an Effect-style API, compile
them to Lua, and hot-reload them onto in-game computers from your editor.

```
 dev machine                    relay (Cloudflare)              Minecraft server
┌──────────────┐  outbound wss ┌──────────────────┐  outbound wss ┌──────────────┐
│ cc-effect dev│──────────────►│ Session DO       │◄──────────────│ agent.lua    │
│ (watch+push) │               │  dev ⇄ agents    │◄──────────────│ agent.lua    │
└──────────────┘               └──────────────────┘                └──────────────┘
```

Type `wget run <url>` once on each computer. After that, every save rebuilds, pushes and
restarts the program, and logs and errors stream back to your terminal.

## Layout

| Package                   | Target | What                                                                            |
| ------------------------- | ------ | ------------------------------------------------------------------------------- |
| `apps/cli`                | Bun    | `cc-effect dev` / `build` (Effect v4 CLI)                                       |
| `apps/relay`              | Worker | Relay: Worker + one Durable Object per session, deployed with Alchemy           |
| `packages/protocol`       | TS     | Wire protocol (Effect Schema), shared by the CLI and the relay                  |
| `packages/relay-core`     | TS     | Pure routing and secrets, shared by the Durable Object and a future local relay |
| `packages/agent`          | Lua    | `agent.lua`, the on-computer agent, plus `renderAgent()`                        |
| `packages/toolchain`      | build  | Compiles programs on the real `effect` to one Lua file; off-game emulator       |
| `packages/cc`             | Lua    | CC as Effect services (`Term`, `Peripheral`, events as Streams, `runMain`)      |
| `packages/runtime`        | Lua    | Earlier Effect-shaped runtime; no longer used, to be removed                    |
| `packages/tstl-plugin`    | build  | Required TSTL patch (see `docs/tstl-findings.md`)                               |
| `packages/tsconfig`       | config | `base` (max strict), `node`, `worker`, `lua`                                    |
| `examples/hello`          | Lua    | Smallest program                                                                |
| `spikes/effect-on-cobalt` | Lua    | Spike: the real `effect` compiled to Lua, running on Cobalt (see its README)    |

## Commands

```sh
bun install            # also runs `effect-tsgo patch --oxlint` (Effect LSP and lint rules)
bun run build          # turbo: tstl-plugin, toolchain, example -> examples/hello/dist/main.lua
bun run lint           # oxlint (type-aware, includes TS errors); `bun run lint --fix` to autofix
bun run format         # oxfmt; CI: `bunx oxfmt --check`
bun run typecheck
bun run test
bun run deploy         # relay via Alchemy (first: bun run --cwd apps/relay alchemy profile edit --add Cloudflare)
```

## Tooling notes

- **Lint:** `oxlint.config.ts` = `@cloudflare/oxlint-config` + `@effect/tsgo` `strict` + `@interfere/landmines`
  (every rule, all at `error`), type-aware with `typeCheck` on. Exceptions are explained in `docs/lint.md`.
- **Effect dev tools:** `@effect/tsgo` patches TypeScript 7 and oxlint on install. In VS Code, pick
  "Use Workspace Version" for TypeScript and install the recommended extensions.
- **Two TypeScripts:** TS 7 for type-checking, TS 6.0.2 for `tstl` only (isolated linker, see `bunfig.toml`).
- **oxlint version and `tsrs`:** see `docs/lint.md` ("Tool constraints").

## Status

| Piece                                 | State                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Protocol, relay routing, agent render | Implemented, unit-tested                                                                                                        |
| `agent.lua`                           | Runs on a headless CC: Tweaked computer against a stand-in dev server (install, push, restart, logs); not yet against the relay |
| Relay Worker + Durable Object         | Type-checks, **not yet deployed**                                                                                               |
| `cc-effect dev`                       | Creates a session and prints the install command; watch/push/restart is TODO                                                    |
| Local (in-process) relay for LAN      | TODO                                                                                                                            |
| Source-mapped tracebacks              | TODO (TSTL already emits `.lua.map`)                                                                                            |
| Real `effect` on CC                   | Runs on CC's own computer core, headless (0.26–0.5 MB bundles); not yet in a Minecraft world; `docs/toolchain.md`               |
