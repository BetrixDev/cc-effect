# `@cc-effect/runtime` design

An Effect-shaped core that compiles to Lua with TypeScriptToLua.

## Real `effect` on CC

This package was built on the assumption that the real `effect` can't run under TSTL. The spike in
[`spikes/effect-on-cobalt`](../spikes/effect-on-cobalt/README.md) shows that it can. Effect v4,
compiled from its own source, passes a 15-check scorecard on Cobalt, CC: Tweaked's VM. The checks
cover layers, fibers, interruption, Stream, Schema and Schedule. Warm, it runs about 170k effect
ops/s. The real blockers were silent TSTL miscompiles, not BigInt or WeakRef, and the spike works
around all of them.

The plan is to replace this package with the real `effect`. Nothing depends on it any more; it is
removed once a program has run in game.

1. **Toolchain package.** Done: `packages/toolchain` ([`docs/toolchain.md`](toolchain.md)) compiles
   `effect` once into a cached Lua library that programs link against, and is tested on wasmoon in
   vitest. Not done: running a subset of Effect's own tests through it, and Cobalt in CI.
2. **CC platform layer.** Done: the event loop sits on `os.startTimer`, `os.queueEvent` and
   `os.pullEventRaw` (Effect's Scheduler and Clock use it through `setTimeout`/`setImmediate`), and
   `@cc-effect/cc` provides `CcRuntime.runMain`, `CcLogger`, `Term`, `Peripheral` and `Events` as
   Effect services. `examples/hello` and `cc-effect build` use them. They run on a headless CC:
   Tweaked computer (CC's own core library) in the tests. Not done: a Minecraft world.
3. **Size.** Done: dropping comments, shaking unused declarations and minifying (renamed locals)
   took `examples/hello` from 3.1 MB to 0.26 MB and the scorecard fixture to 0.49 MB, checked on
   Cobalt. Not done: loading programs from memory through `agent.lua` instead of writing them to disk.
4. **Fidelity.**
   - Choose a string model: bytes or UTF-16.
   - Implement real typed-array views.
   - Harden the regex engine.
   - Report TSTL bugs upstream (`arguments`, anonymous class crash, local limit) and the Cobalt
     local-limit difference.
5. **Retire this package** once programs, the examples and the agent run on real `effect`.
6. **Effect UI on monitors** on top of that.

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
