# Spike: real `effect` on Cobalt

Compiles the real `effect` package (v4, from its TypeScript source) to Lua with TypeScriptToLua and
runs it on [Cobalt](https://github.com/SquidDev/Cobalt), the Lua VM inside CC: Tweaked.

**Result:** all 15 checks in `programs/scorecard.ts` pass on Cobalt 0.9.10: services and `Layer`,
tagged errors and `catchTag`, `forkChild`/`join`, interruption, concurrent `forEach`, `race`,
`timeout`, `Queue`, `Schedule`, `Stream`, `Schema` decoding (with its error messages), duration
strings and `acquireRelease`.

This is a spike. The goal is a real package (see "Next steps"), not more patches here.

## Running

```sh
bun run spike:build [scorecard|bench|basic|cc-events|cc-term] # -> .work/bundle.lua (effect source is copied into .work/)
bun run spike:cobalt                          # Cobalt; needs a JDK, downloads the Cobalt jar once
bun run spike:wasmoon                         # Lua 5.4 in WASM: quicker loop, less faithful
```

Run these from `spikes/effect-on-cobalt`. TSTL diagnostics go to `.work/diagnostics.txt`. Most
of them are for files that are type-checked but never run.

The harness (`cobalt/Runner.java` or `scripts/run-wasmoon.mjs`, plus `cobalt/ccbios.lua`) stands in for
CC's bios and event queue: `package`/`require`, `os` (with `startTimer`, `queueEvent`,
`pullEventRaw`), `bit32`, `print`, plus `term`, `colours` and `peripheral` with a monitor on `top`.
Screens are printed, in ANSI colour, when the program ends. It runs the program as a coroutine the way CC does. While the
program waits, the clock jumps to the next timer or event, so long sleeps finish at once. A program
can ship `programs/<name>.events.lua` with events to inject at given times (`char`, `redstone`,
`terminate`, ...). The harness reports the longest stretch the program ran without yielding.

## CC platform layer

The event loop is Lua (`lua/prelude.lua`) and sits on CC's event queue, as Node's sits on libuv:

- `setTimeout`/`setInterval` use `os.startTimer`.
- `setImmediate` work drains in 50 ms slices. Between slices the loop yields to CC with
  `os.queueEvent` and `os.pullEventRaw`, so busy programs never hit "Too long without yielding".
- Other events go to listeners on `__cc`, an EventTarget. An unhandled `terminate` ends the program.

`platform/` builds on that, using Effect's own APIs:

- `Events.events(name)` (also `Cc.events`) is `Stream.fromEventListener(__cc, name)`.
- `Term` is a service over any CC terminal object. `Term.layer` is the computer's screen and
  `Term.layerMonitor()` the first monitor. It has `write`, `print` (wraps and scrolls), `clear`,
  `size` and `withColours`, which restores the previous colours afterwards.
- `Peripheral.find` fails with `PeripheralNotFound` (a `Data.TaggedError`). `Peripheral.attached`
  and `detached` are Streams.
- `Logger.layer` writes `12:34:56 INFO message` through `Term`, with the level in colour and a
  failure's Cause in red.
- `Cc.runMain` is `Runtime.makeRunMain` with `Cc.layer` (screen `Term` plus the logger) provided, so
  a crash is logged the same way. `terminate` (Ctrl+T) interrupts the main fiber, so finalizers
  run before the program exits, and prints "Terminated".

`programs/cc-events.ts` exercises this: a ticker on `Schedule.spaced`, redstone and `char` events as
Streams, 100k effects of busy work (longest run without yielding: about 130 ms on Cobalt), then
Ctrl+T running the `ensuring` finalizer. `programs/cc-term.ts` draws a status board on the monitor,
recovers from a missing printer and ends on a typed failure.

## Pipeline

1. `scripts/prepass.cjs`: source rewrites on the copied `effect` source, before type-checking.
   - Big modules export their private top-level bindings, because of the local limit below.
   - `IArguments` becomes `ReadonlyArray<any>`.
2. `scripts/transform.cjs`: a TS transformer that TSTL runs. It uses the type checker to find code
   TSTL miscompiles silently, then rewrites it or routes it to the `__P` shims.
3. `@cc-effect/tstl-plugin`: makes `yield*` forward values (`docs/tstl-findings.md` §1).
4. `scripts/bundle.cjs`: follows `require`s from `main.lua` into one file.
   - Every module is **lazy**: its body runs on first field access, so only 56–103 of 85–163
     modules ever initialize.
   - It removes per-module lualib locals (Cobalt local limit) and appends the shims.
5. `lua/`: the shims.
   - `prelude.lua`: `__P` helpers, function metatable, event loop.
   - `postlualib.lua`: JS globals (`Object`, `Array`, typed arrays, `Date`, `JSON`, `Reflect`, …).
   - `regex.lua`: a backtracking JS `RegExp` engine.

## What TSTL gets wrong on Effect

TSTL refuses some code outright, which is easy to spot. Worse, it compiles other code without
complaint and that code fails at runtime.

| Problem                                                                     | How                 | Fix                                                                                                |
| --------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------- |
| `arguments` becomes an undefined global (breaks `dual`, so every pipeable API) | silent              | rest parameter plus the real count from `select("#", ...)`                                     |
| `0`, `""` and `NaN` are truthy in Lua                                       | silent              | the type checker finds conditions that may hold them and wraps those (148 sites in the core)       |
| `function F() {}; F.prototype = Proto` (every core data type)               | silent              | turn into TSTL classes; `__P.setClassProto`                                                        |
| Functions used as objects (`fn.length`, `Context.Service` keys, `k in fn`)  | silent              | `debug.setmetatable` on functions; properties live in a weak side table                            |
| `IArguments` / untyped `.call`, `.apply`, `.bind`                           | silent              | retype; runtime helpers                                                                            |
| `x[Symbol.iterator]()` on plain Lua arrays                                  | silent              | `__P.getIterator`                                                                                  |
| Getters on prototype objects get the prototype as `this`                    | silent              | prototypes use lualib's descriptor-aware `__index`                                                 |
| Regex literals, `Object.create`/`is`/`hasOwn`/…, `Math.imul`, getters in object literals, `#private` | compile error | shims; JS regex engine in Lua                                                          |
| Anonymous class expressions                                                 | TSTL crash          | name them                                                                                          |
| lualib `Error` sets an own `name` (hides `TaggedError`'s), drops `cause`, raw Lua `stack` | silent | `Error` constructor patched to JS semantics in `postlualib.lua`                              |
| More than 200 locals in a function                                          | Lua won't load file | export privates; lualib helpers as globals                                                         |

## Cobalt specifics

- Lua 5.2. It has `utf8`, `string.pack`, `debug.setmetatable` and `debug.getinfo(f).nparams`. It has
  no `//` or bitwise operators, and no `bit32`, `os` or `package` (CC's bios provides those).
- **The 200-local limit counts the enclosing functions' active locals.** 180 locals in a module plus
  30 in a nested function fails, though PUC Lua accepts it. Module-level locals use up every
  nested closure's allowance.

## Measurements (Cobalt 0.9.10 on JDK 21, warm)

| What                           | Result                            |
| ------------------------------ | --------------------------------- |
| `flatMap` chain                | ~185k ops/s                       |
| `yield*` in `Effect.gen`       | ~160k ops/s                       |
| fork + join                    | ~22k fibers/s                     |
| `Stream.range → map → runFold` | ~1.6M elements/s                  |
| Heap with Effect loaded        | ~8 MB over the bare VM            |
| Load (compile) time            | 110–180 ms                        |
| Bundle size, comments and indentation stripped | 1.0 MB (bench) / 1.9 MB (scorecard)  |
| Same, gzipped                  | 175 KB / 340 KB                   |

Size is the main open problem. TSTL can only tree-shake whole modules, so unused exports ship
anyway. Bun bundles the same programs to 38–142 KB of JS. CC's default disk is 1 MB.

## Known gaps

- Only the harness has run the platform layer, not a computer in game. The dev agent
  (`packages/agent`) runs programs as a coroutine and forwards every event, which is what the
  loop needs.
- The services live in the spike; `@cc-effect/cc` moves onto them once the toolchain package exists.
- Stack frames point into `bundle.lua`, not the TypeScript source.
- Typed-array views over a buffer are copies, not shared memory. There is no wrapping or clamping.
- Strings are bytes, not UTF-16 code units: `length`, `charCodeAt` and the like differ for
  non-ASCII text.
- BigInt is a double, so it loses precision above 2^53 (nanosecond timestamps).
- The regex engine is new. It works on bytes and recurses deeply on long inputs.
- The `getOwnPropertyDescriptor` vs. prototype-descriptor mismatch is avoided only because the
  modules that hit it (crypto, Base64) stay lazy.

## Next steps

The pipeline now lives in `packages/toolchain` (see `docs/toolchain.md`) and the platform layer in
`packages/cc`. This spike stays as the record of how it was found; see "Real `effect` on CC" in
`docs/runtime.md` for the plan.
