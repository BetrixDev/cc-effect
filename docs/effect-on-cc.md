# Real `effect` on CC

Programs are written against the real `effect` package (v4) and compiled to Lua for CC: Tweaked.
This replaced `@cc-effect/runtime`, an Effect-shaped core written on the assumption that the real
`effect` couldn't run under TypeScriptToLua. The spike in
[`spikes/effect-on-cobalt`](../spikes/effect-on-cobalt/README.md) showed that it can: the real
blockers were silent TSTL miscompiles, not BigInt or WeakRef, and the toolchain works around all of
them.

## Where it stands

1. **Toolchain.** Done: `packages/toolchain` ([`toolchain.md`](toolchain.md)) compiles `effect` once
   into a cached Lua library, compiles the program and its Lua packages, and links one file. Not
   done: running a subset of Effect's own tests through it.
2. **CC platform layer.** Done: the event loop sits on `os.startTimer`, `os.queueEvent` and
   `os.pullEventRaw` (Effect's Scheduler and Clock use it through `setTimeout`/`setImmediate`), and
   `@cc-effect/cc` provides `CcRuntime.runMain`, `CcLogger`, `Term`, `Peripheral` and `Events` as
   Effect services, plus a typed kind for every documented peripheral (`Inventory`, `Modem`,
   `Monitor`, ...), whose main-thread calls yield without stopping other fibers (`Raw.call`); see
   [`plans/peripherals.md`](plans/peripherals.md).
3. **Size.** Done: dropping comments, shaking unused declarations and minifying took
   `examples/hello` from 3.1 MB to 0.26 MB and the largest fixture (the scorecard) to 0.49 MB, under
   CC's 1 MB disk.
4. **Running on CC.** Done: the tests run programs on a headless CC: Tweaked computer (CC's own core
   library, BIOS, ROM and shell on Cobalt), including `agent.lua` receiving a program over its
   websocket and forwarding `Effect.log`, and the full dev loop through the deployed relay
   (`cc-effect dev` → relay → headless computer running the `wget run` command). In a Minecraft
   world, `examples/hello` runs through `cc-effect dev` and the deployed relay (2026-12-03).
5. **Retire `@cc-effect/runtime`.** Done.
6. **Fidelity.**
   - Choose a string model: bytes or UTF-16.
   - Implement real typed-array views.
   - Harden the regex engine.
   - Keep the function metatable (`fn.length`, `fn.call`) from affecting other programs on the
     computer.
   - Report TSTL bugs upstream (`arguments`, anonymous class crash, local limit) and the Cobalt
     local-limit difference.
7. **Effect UI on monitors.** Done on the headless computer: `effect` 4.2.0 ships the UI core as
   `effect/ui`, and `@cc-effect/ui` ([`ui.md`](ui.md)) hosts it on the screen or a monitor, with
   `box`/`text`/`button`/`meter` elements, flex-style layout in CC colours, row-diffed `blit`
   drawing, clicks and touches as `press`, and subscriptions. `examples/dashboard` runs it under
   `cc-effect dev`. Getting there fixed three toolchain bugs that any program could hit: Queues lost
   messages (so `Stream.merge` broke), `Stream.tick` never emitted, and modules that register
   themselves on import (`effect/ui/Subscription`) never ran. `examples/dashboard` also runs in a Minecraft world.
