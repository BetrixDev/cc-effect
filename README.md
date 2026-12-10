# cc-tweaked-effect

Write [CC: Tweaked](https://tweaked.cc/) programs in TypeScript with [Effect](https://effect.website/), compile them to Lua, and hot-reload them onto in-game computers.

Documentation: [cc-effect.com](https://cc-effect.com)

## Quick start

```sh
bun create cc-effect my-program
cd my-program
bun run dev
```

Run the printed `wget run <url>` command once on each in-game computer. From then on, every save rebuilds, pushes and restarts the program, and logs stream back to your terminal.

## Packages

| Package                           | Description                                                    |
| --------------------------------- | -------------------------------------------------------------- |
| `@cc-effect/cc`                   | CC: Tweaked as Effect services: terminal, peripherals, events  |
| `@cc-effect/ui`                   | `effect/ui` on the computer screen or a monitor                |
| `@cc-effect/turtle`               | Turtles as an Effect service, with a simulated world for tests |
| `@cc-effect/advanced-peripherals` | Typed handles for Advanced Peripherals blocks and upgrades     |
| `@cc-effect/create`               | Typed handles for Create peripherals                           |
| `@cc-effect/toolchain`            | Compiles an Effect program to a single Lua file                |
| `create-cc-effect`                | Project scaffolder                                             |

The CLI lives in `apps/cli`, the relay in `apps/relay`, and the documentation site in `apps/docs`. Example programs are in `examples/`.

## Development

Requires [Bun](https://bun.sh/) 1.4.5 or later.

```sh
bun install
bun run build
bun run test
bun run lint
bun run typecheck
```

Design notes are in [`docs/`](docs/).
