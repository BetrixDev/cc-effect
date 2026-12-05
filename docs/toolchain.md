# Toolchain

`@cc-effect/toolchain` compiles a program written against the real `effect` package into one Lua
file for CC: Tweaked. `cc-effect build` and `cc-effect dev` call it on a project's `src/main.ts` and
write `dist/main.lua`. It grew out of [`spikes/effect-on-cobalt`](../spikes/effect-on-cobalt/README.md).

```ts
import { build, emulate } from "@cc-effect/toolchain";

const { code } = build({ entry: "src/main.ts" });
const { output } = await emulate(code, { events: [{ at: 1000, event: ["char", "a"] }] });
```

## Pipeline

1. **Libraries.** `effect` is compiled from its TypeScript source once per `effect` version and
   toolchain build, into `.cc-effect/cache` in the project (about 15 s; TSTL emits nothing under
   `node_modules`, so the cache can't live there). Dependencies that declare
   `"cc-effect": { "source": "./src/index.ts" }`, such as `@cc-effect/cc`, are compiled the same way,
   in place, cached by a hash of their source. Only workspace packages work this way for now.
2. **Program.** The entry and the local files it imports are type-checked and compiled in memory
   (about 0.5 s). Type errors fail the build with their locations. Imports of `effect` and of Lua
   packages stay as `require` names.
3. **Link.** `require`s are followed from the entry. `import { Effect } from "effect"` is resolved to
   `effect/Effect` in the emitted Lua, so only modules the program reaches are linked, not every
   module the index re-exports. Modules load lazily: a module's body runs on first field access.
   A module whose top level calls into another module (a registration, like `effect/ui`'s
   `subscriptions.load(sync)` in `Subscription.ts`) runs as soon as it is required, as an import
   would; otherwise its registration would wait for a field access that may never come.
4. **Runtime.** The output starts with `lua/prelude.lua` (shims and the event loop), then the
   modules, `lua/postlualib.lua` (JS built-ins) and `lua/regex.lua` (a JS RegExp engine), and ends
   by running the entry and the event loop.
5. **Shake.** Top-level statements of library modules that nothing reaches are dropped
   (`src/shake.ts`). A declaration (`local x = …`, `____exports.f = …`) is kept if a kept statement
   uses it, through a local, its module's `____exports.f`, or `M.f` of a `local M = require("m")`;
   setup attached to it (`Foo.name = …`, `__TS__ClassExtends(Foo, …)`) goes with it; anything else
   is kept. Any other use of a module table keeps the whole module. The program's own modules are
   never shaken. This relies on `effect` having no top-level side effects (`"sideEffects": []`).
6. **Minify.** Locals are renamed to the shortest names free in their scope (`src/rename.ts`, on
   `luaparse`'s AST), then comments and spaces are dropped (`src/minify.ts`). Line breaks are kept,
   so line numbers in errors match the readable bundle. Comments are already gone by then:
   `removeComments` keeps `effect`'s TSDoc out of the Lua.

Code generation is fixed, so programs and libraries agree on calling conventions: Lua 5.2, full
lualib, functions take `self`. Only type settings (`types`, `typeRoots`) come from a project's
tsconfig, for the CC global declarations. The program must use the same `effect` version as the
toolchain.

## Source rewrites

TSTL handles most of `effect`; these are the rewrites that make up the difference. The transformer
(`src/transform.ts`) runs inside TSTL, after type-checking:

| JS feature                                           | Rewrite                                                  |
| ---------------------------------------------------- | -------------------------------------------------------- |
| `a \|\| b`, `a && b`, conditions that may be 0/""    | `__P.orElse`, `__P.andThen`, `__P.truthy` (JS falsiness) |
| `arguments`                                          | rest parameter, destructured into the declared names     |
| Prototype-style constructor functions                | classes, plus `__P.setClassProto` for `F.prototype = P`  |
| Regex literals                                       | `__P.RegExp` (the Lua regex engine)                      |
| `Object.create`/`is`/`hasOwn`/…, `Math.imul`/`clz32` | `__P.Object_*`, `__P.Math_*`                             |
| `call`/`apply`/`bind` on untyped values              | `__P.fn_*`                                               |
| `fn.length`, `fn.name`                               | `__P.fnProp`                                             |
| `x[Symbol.iterator]()`                               | `__P.getIterator` (plain arrays have none)               |
| String methods TSTL lacks (`match`, `at`, …)         | `__P.str_*`                                              |
| Getters and setters in object literals               | `__P.defineProperty` chains                              |
| `#private` names, anonymous class expressions        | renamed (TSTL rejects or crashes on them)                |

The source prepass (`src/prepass.ts`) runs on the copy of `effect` before type-checking: it types
`IArguments` as an array, points `effect`'s imports of itself at the copy, maps `effect/ui`'s
`#ui/dev` and `#ui/hot` imports to their production modules, and exports private bindings of
modules with over 90 of them (Lua allows 200 locals per function, and Cobalt counts enclosing
functions' locals too). It also patches three spots that compile to wrong Lua:

- `MutableList` cleared a taken slot (`array[offset] = undefined`). In Lua that leaves a hole, `#`
  shrinks, and the next append lands behind the read offset, so a Queue lost every message after
  its first waiting take (and `Stream.merge`, built on one, emitted `nil` chunks).
- `Stream.tick` emitted `[undefined]`, an empty table in Lua, so it never emitted. It emits `true`.
- `effect/ui` calls another module's `export let loaded` optionally (`subscriptionCore.loaded?.(inst)`);
  TSTL emitted that call on the calling module's own exports. It reads the value into a local first.

## Off-game emulator

`emulate` runs a built program in wasmoon (Lua 5.4) under `lua/emulator.lua`, a stand-in for CC's
bios and event queue. It has a 51x19 terminal, a 39x12 monitor on `top`, and events injected at
given times. While the program waits, time jumps to the next timer or event. It prints each screen
when the program ends, and the longest run without yielding (CC kills a computer at about 7 s). The
spike's `run-cobalt.mjs` runs the same bundle on Cobalt, CC's actual VM.

## Headless CC: Tweaked

`@cc-effect/toolchain/craftos` runs a built program on a real CC: Tweaked computer without
Minecraft: CC's own core library (1.122.0), BIOS, ROM and CraftOS shell on Cobalt, with its yield
timeout and 1 MB disk (`headless/HeadlessComputer.java`). It needs a JDK; `prepareCraftOS`
downloads the jars into `.craftos/` once and compiles the runner.

```ts
import { runOnCraftOS } from "@cc-effect/toolchain/craftos";

const { screen, monitor } = await runOnCraftOS(code, { monitor: true, events, tickMs: 5 });
```

The program runs through the shell from `startup.lua`; the computer shuts down when it returns.
Game ticks are driven from the host, so `tickMs` below 50 runs timers faster than in game (CPU-bound
work does not speed up). `--monitor` attaches a 39x12 monitor on `top`. With `ready: "text"`, event
times count from when that text first shows on the screen or monitor, so a program still loading
misses none; `until: "text"` ends the run (`ending: "done"`) once its text shows. The tests run the
scorecard, events and monitor fixtures this way when a JDK is installed.

What it caught that wasmoon and bare Cobalt could not:

- A program runs in its own environment table on CC, not in `_G`. `effect` reads
  `globalThis.RegExp`, which is `_G.RegExp` in Lua, so the runtime's globals were invisible to it.
  The prelude now sets `_G = _ENV`, which also keeps the runtime's globals out of the shared `_G`.
- lualib wasn't linked into programs that don't use `effect`; file names with dots didn't link.

## Known gaps

- The headless runner is CC's real computer, but without the game's peripherals (only its own
  monitor stand-in); programs using other peripherals are only checked in a world.
- The function metatable (for `fn.length`, `fn.call`, and functions with fields and a prototype,
  as `effect/ui` components and element builders are) is VM-wide, so it applies to every program
  on the computer, not just this one.
- A CC event nothing listens for is dropped, as in JS. A program that is still starting misses
  events, so tests on the headless computer either schedule theirs a few seconds of game time in
  (at `tickMs: 5`, 1 s of game time is 100 ms) or, more reliably, start them with `ready`.
- A Lua table can't hold `nil`: an array of `undefined` (`[undefined]`, `Array.of(undefined)`) is
  empty. `effect`'s own case (`Stream.tick`) is patched; a program's `Stream<void>` built from such
  arrays emits nothing.
- `effect/ui` is compiled in (its host-neutral modules, with `#ui/dev` and `#ui/hot` mapped to
  their production builds). Array and string methods called on `any`-typed values go through a
  runtime check (`__P.anyCall`), since TSTL can't tell an array from an object there.
- Bundles are 0.27 MB (`examples/hello`) to 0.51 MB (the `effect/ui` counter fixture). lualib is always
  linked whole (87 KB before minifying).
- Object key order isn't kept (Lua tables), so `JSON.stringify` can order keys differently.
- Strings are bytes, not UTF-16; BigInt is a double; typed-array views are copies.
- Stack traces point into the bundle, not the TypeScript source, and show short local names.
- Effect's own test suite isn't run through the toolchain yet.
