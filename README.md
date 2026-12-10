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

| Package                         | Target | What                                                                             |
| ------------------------------- | ------ | -------------------------------------------------------------------------------- |
| `apps/cli`                      | Bun    | `cc-effect dev` / `build` (Effect v4 CLI)                                        |
| `apps/relay`                    | Worker | Relay: Worker + one Durable Object per session, deployed with Alchemy            |
| `apps/docs`                     | Next   | The docs site, [cc-effect.com](https://cc-effect.com) (Fumadocs)                 |
| `apps/storage-brain`            | Lua    | Storage Brain: keeps ME/RS stock between goals and limits set from chat          |
| `packages/create-cc-effect`     | Bun    | `bun create cc-effect <dir>`: scaffolds a project like `examples/hello`          |
| `packages/protocol`             | TS     | Wire protocol (Effect Schema), shared by the CLI and the relay                   |
| `packages/relay-core`           | TS     | Pure routing and secrets, shared by the Durable Object and the CLI's local relay |
| `packages/agent`                | Lua    | `agent.lua`, the on-computer agent, plus `renderAgent()`                         |
| `packages/toolchain`            | build  | Compiles programs on the real `effect` to one Lua file; emulator, headless CC    |
| `packages/cc`                   | Lua    | CC as Effect services (`Term`, peripherals, events, `runMain`, `ModemRpc`)       |
| `packages/ui`                   | Lua    | `effect/ui` on the screen or a monitor: elements, layout, touch (`docs/ui.md`)   |
| `packages/turtle`               | Lua    | Turtles as an Effect service: moves, digging, inventory, `Pose`/`Gps`/`goTo`     |
| `packages/advanced-peripherals` | Lua    | Advanced Peripherals (MC 1.21.1): every block and turtle upgrade                 |
| `packages/create`               | Lua    | Create (MC 1.21.1): every Create peripheral and the Tweaked Controller           |
| `packages/tstl-plugin`          | build  | Required TSTL patch (see `docs/tstl-findings.md`)                                |
| `packages/tsconfig`             | config | `base` (max strict), `node`, `worker`, `lua`                                     |
| `examples/hello`                | Lua    | Smallest program                                                                 |
| `examples/dashboard`            | Lua    | An `effect/ui` dashboard on a monitor (or the screen), with a ticking clock      |
| `examples/storage`              | Lua    | Item totals across inventories on a monitor; answers counts over a modem         |
| `examples/modem-rpc`            | Lua    | A storage server and its client over a modem, with `effect/rpc` and `ModemRpc`   |
| `examples/turtle`               | Lua    | A tunnel miner: refuels, digs out and back, returns home with `Pose.goTo`        |
| `examples/advanced-peripherals` | Lua    | Chat Box, Player Detector and ME Bridge together                                 |
| `examples/create`               | Lua    | Create peripherals: stations, speed controllers, display links                   |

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

| Piece                                 | State                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| Protocol, relay routing, agent render | Implemented, unit-tested                                                        |
| `agent.lua`                           | Works in game through the deployed relay; tested on a headless CC computer      |
| Relay Worker + Durable Object         | Deployed; the dev loop runs through it                                          |
| `cc-effect dev`                       | Watches, builds, pushes and restarts (hot reload); logs and errors stream back  |
| Local (in-process) relay for LAN      | `cc-effect dev --local`                                                         |
| Source-mapped tracebacks              | TODO (TSTL already emits `.lua.map`)                                            |
| Real `effect` on CC                   | Works in game; 0.26–0.5 MB bundles; `docs/effect-on-cc.md`                      |
| Effect UI (`@cc-effect/ui`)           | Works in game (`examples/dashboard`)                                            |
| Typed peripherals (`@cc-effect/cc`)   | Every documented kind; works in game (`examples/storage`, `examples/modem-rpc`) |
| Turtles (`@cc-effect/turtle`)         | Works in game                                                                   |
| Advanced Peripherals, Create          | On headless CC against fakes; not yet tried in game                             |
