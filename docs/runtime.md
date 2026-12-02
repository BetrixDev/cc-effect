# `@cc-effect/runtime` design

An Effect-shaped core that compiles to Lua with TypeScriptToLua.

## Why not `effect` itself

The real `effect` package relies on BigInt (Duration), RegExp, WeakRef/FinalizationRegistry and a JS
microtask scheduler. TypeScriptToLua can't lower any of these, and the package's size would use up a
large share of a computer's 1 MB disk. Spike it before deciding to drop this package (see
[tstl-findings.md](./tstl-findings.md), "Open issues").

## Model

An Effect is a tree of primitive ops (`internal/core.ts`) interpreted by a loop (`internal/run.ts`).
The only op that leaves the interpreter is `Await` (wait for a CC event), which becomes
`coroutine.yield(filter)`. Every fiber therefore yields to CC's event queue, so "Too long without
yielding" can't happen, and many fibers can share one computer.

## Status

Single fiber; no services (`R`), no interruption, no Cause/defects.

## Roadmap

- Context/Layer: services as a Lua table keyed by service id.
- Multiple fibers (fork/join/race/interrupt) on our own scheduler.
- `@cc-effect/cc` modules: Events (Stream), Rednet, Turtle (`Blocked` / `NoFuel`), Fs, Http, each
  as a service so programs can be tested against mock layers off-game.
- Typed `Peripheral.find` overloads per peripheral type.
