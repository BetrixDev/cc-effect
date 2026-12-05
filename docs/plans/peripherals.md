# Plan: fully typed, Effect-ful peripherals

Status: all phases done (2026-12-04), on headless CC against fakes; not yet tried in a Minecraft
world. See "As built" for where the code differs from this plan. Scope and decisions agreed 2026-12-04; scope widened to every
documented peripheral the same day.

## Goal

Every peripheral documented on [tweaked.cc](https://tweaked.cc/) gets a typed, Effect-ful API in
`@cc-effect/cc`: every method an `Effect`, events as `Stream`s, resources scoped, failures typed.

## Decisions

- **Shape: hybrid.** Handles are the core (`Peripheral.find(Inventory)` returns a value you pass
  around); a one-line `Peripheral.Service` turns any kind into a `Context.Service` with a `layer`
  for programs that want "which peripheral" as configuration and test doubles.
- **Detach: on every method.** Every method's error channel carries `PeripheralDetached { name }`.
  CC never throws for it (Findings 3): `internal/device.ts` turns a `nil` result into
  `PeripheralDetached` when `peripheral.isPresent(name)` is then false. `Peripheral.reconnecting`
  gives a fresh handle on each re-attach for programs that should survive an unplugged peripheral.
- **Data: plain TypeScript types**, not `Schema`, for peripheral data (bundle size and CPU on CC).
  Sparse Lua tables become `ReadonlyArray<{ slot, … }>`, multiple returns become structs, `nil`
  becomes `Option`, colours are `Term.ColourName` (sets of them for bundled redstone), never
  bitmasks. Modem payloads stay `unknown` for the caller to decode.
- **Main-thread calls become async** (toolchain change, see Findings 1), through `Raw.call`. Every
  peripheral call goes through it, monitors' included: it costs about 12 µs more than
  `Effect.sync` (Findings 6), and that saves knowing which methods yield.
- **`Raw` is public.** `Raw.call(() => …)` runs any raw CC code (turtle, `http`, `sleep`, a modded
  peripheral) without stopping other fibers, failing with `RawCallError { message, error }`. It is
  the escape hatch for what the typed kinds don't cover, and what `internal/device.ts` builds on.
- **The computer's own `redstone` API** shares the `RedstoneRelay` interface (`Redstone.local`).
- **Own declarations.** The raw `peripheral` API is typed in `packages/cc/src/internal/api.ts`,
  checked against tweaked.cc, not taken from `@jackmacwindows/craftos-types`.

## Findings that shape it

Findings 1 and 3-6 were observed on CC: Tweaked 1.122.0 headless, by
`packages/toolchain/fixtures/peripherals-spike.ts` (its test is in `src/craftos.test.ts`). It runs
each case with bare calls and through `Raw.call`.

1. **Main-thread methods block the whole program, and lose events and timers.** Generic
   peripherals (`inventory`, `fluid_storage`, `energy_storage`), drive methods and wired-modem
   remote calls run on the Minecraft main thread: the call yields inside, waiting for
   `task_complete`, and takes one game tick (51 ms each over 25 back-to-back `list()` calls). The
   event loop (`packages/toolchain/lua/prelude.lua`, `__P.runLoop`) runs every fiber on one
   coroutine, so `chest.list()` freezes every fiber. Observed: 0 of 17 `char` events sent during
   such calls arrived (17 of 17 while idle), and a `timer` event due meanwhile was lost too, so an
   `Effect.sleep` in another fiber never finished. Fixed in Phase 1: `Raw.call` runs the call in
   its own coroutine, which the loop resumes with the events it waits for. Through it, 17 of 17
   chars arrive and the timer fires.
2. **craftos-types has gaps and errors.** No `redstone_relay`, no `hasTypeRemote`, no `turtle`
   type; `ItemDetail.count` is a `string` and `tags` a `string[]` (it is a `{ [tag]: true }` table);
   several nil-returning methods are typed non-nil (`getLabel`, `getDiskLabel`, `runCommand`'s
   message); `callRemote` arguments are typed `string[]`.
3. **Detach is never an error.** CraftOS's `peripheral.call` (which `peripheral.wrap`'s functions
   use) checks `isPresent` first and returns `nil` when the peripheral is gone. A main-thread
   call already in flight when its peripheral detaches also returns `nil` (3 of 3 runs, for both
   `pushItems` and `getDiskID`). The native `"No peripheral attached"` error can only come from
   the gap between that `isPresent` check and the call. So detach is detected after the fact: a
   `nil` result, then `isPresent` false. `nil` from a method that can return it (an empty slot)
   or from one that returns nothing (`setOutput`) costs one extra `isPresent` call.
4. **A CC call that yields, made in an `Effect.gen` body, ends the program.** TSTL generators
   are coroutines, so the yield (`task_complete` for a main-thread method, `timer` for `sleep`)
   goes to the generator instead of to CC. The fiber gets "Not a valid effect: task_complete", or
   the program just exits with code 1. `Effect.exit` doesn't catch either. Calls made from the
   fiber loop (inside `Effect.sync`) yield to CC as they should, and calls that don't yield are
   fine anywhere. `Raw.call` is safe even from a generator body: the call's own coroutine catches
   the yield. A user who calls raw `sleep` or `os.pullEvent` bare in a generator still hits this;
   `Raw.call`'s docs say so.
5. **Smaller facts.**
   - Errors thrown by peripheral methods arrive prefixed with the caller's position
     (`/program.lua:19822: Slot out of range …`). `RawCallError.message` has it stripped.
   - `peripheral.getType` returns every type (`"minecraft:chest", "inventory"`).
   - Headless used CC's `NoWorkMainThreadScheduler`, which fails every main-thread call with
     "Cannot schedule tasks". The runner now uses a real `MainThread`, ticked with the game.
6. **`Raw.call` costs little, and lets main-thread calls overlap.** 1000 calls to a relay's
   `getInput` took 5 ms bare, 10 ms as `Effect.sync` and 22 ms as `Raw.call` (real time,
   headless). 27 `getItemDetail` calls take 27 ticks one after another, but 1 tick with
   `Effect.forEach(..., { concurrency: "unbounded" })`. So `Inventory` can read every slot's
   details in one tick. Interrupting a pending `Raw.call` (Ctrl+T during `sleep(30)`) abandons it
   at once.

## Module layout (`packages/cc/src`)

```
Peripheral.ts           barrel of peripheral/: kind · find · findAll · wrap · reconnecting · generic
                        · Service · attached/detached · errors
peripherals/            one module per kind (Monitor, Inventory, Modem, Speaker, RedstoneRelay,
                        Drive, Printer, Command, Computer, FluidStorage, EnergyStorage), grouped by
                        the devices/network/storage barrels; index.ts adds the Redstone namespace
Redstone.ts             Redstone.local: the computer's own sides
internal/api.ts         our own declarations of the `peripheral` API
internal/device.ts      a Device: calls through Raw.call, mapping nil-and-gone to
                        PeripheralDetached and errors to PeripheralCallError; events by peripheral
internal/decode.ts      Option-returning decoders for Lua results
Raw.ts                  Raw.call and RawCallError (done in Phase 1)
```

The index exports each kind as a value and a type of the same name:
`import { Peripheral, Inventory } from "@cc-effect/cc"`, then `Peripheral.find(Inventory)` gives an
`Inventory`.

## Shared API

```ts
Peripheral.find(Inventory, { filter? })          // Effect<Inventory, PeripheralNotFound>
Peripheral.findAll(Inventory)                    // Effect<ReadonlyArray<Inventory>>
Peripheral.wrap(Inventory, "minecraft:chest_0")  // Effect<Inventory, PeripheralNotFound | PeripheralTypeMismatch>
Peripheral.reconnecting(Monitor, { name? })      // Stream<Monitor>: a fresh handle on each attach
Peripheral.generic("mekanism:reactor_0")         // { types, methods, call(method, ...args) } for modded peripherals
Peripheral.kind("my:type", (raw, name) => …)     // public, so users can type their own peripherals
Peripheral.attached / Peripheral.detached        // Stream<{ name }>

class Storage extends Peripheral.Service<Storage>()("Storage", Inventory) {}
Storage.layer({ name: "minecraft:barrel_2" })    // or .layer() for the first one found
```

Lookup uses `peripheral.hasType`, so a chest matches both `Inventory` and `"minecraft:chest"`.

**Errors**

- `PeripheralNotFound { type | name }`
- `PeripheralTypeMismatch { name, expected, actual }`
- `PeripheralDetached { name }`: on every method.
- `PeripheralCallError { name, method, message }`: documented throws that don't need their own type.

## Each kind

**Monitor**

- `term`: the existing `Term` service over this monitor.
- `setTextScale(0.5 | 1 | … | 5)`, `textScale`.
- `touches: Stream<{ x, y }>`, `resizes: Stream<void>`, both filtered to this monitor.
- Methods stay synchronous: monitors don't run on the main thread.

**Modem**

- `messages(channel)`: scoped stream; opens the channel, closes it on finalize. Each message is
  `{ channel, replyChannel, payload: unknown, distance: Option<number> }`.
- `transmit({ channel, replyChannel, payload })`.
- A channel outside 0..65535, or more than 128 open, fails with `ModemChannelError`.
- `WiredModem`: a separate kind (`isWireless()` false) with `remoteNames` and `localName`.

**Inventory** (yielding calls)

- `size`
- `list`: `ReadonlyArray<{ slot, name, count, nbt? }>`.
- `item(slot)`: `Option<ItemDetail>`.
- `itemLimit(slot)`
- `push` / `pull({ to: string | Inventory, fromSlot, limit?, toSlot? })`: the number moved.

**Speaker**

- `playNote({ instrument: Instrument, volume?, pitch? })` and `playSound(...)`. When CC returns
  `false` they fail with `SpeakerBusy`, so `Effect.retry` works on them.
- `playAudio(samples)`: waits on this speaker's `speaker_audio_empty` until the samples are accepted.
- `play(Stream<ReadonlyArray<number>>)`: backpressure handled.
- `stop`

**RedstoneRelay** (and `Redstone.local` for the computer's own sides)

- `Side`: union of the six sides.
- Digital, analog (0..15) and bundled I/O; bundled values are `ReadonlySet<ColourName>`.
- `changes: Stream<void>`, from the `redstone` event.

**Drive**

- `disk`: `Option<{ id, label, mountPath, audioTitle }>`.
- `changes`, filtered to this drive's `disk` and `disk_eject` events.
- `setLabel`, `eject`, `playAudio`, `stopAudio`.

**Printer**

- `page(title?)(use)`: a scoped page. Acquire calls `newPage`; when it returns `false` the page
  fails with `PrinterUnavailable { ink, paper }` (levels read at that moment). Release calls
  `endPage`; `false` fails with `PrinterPageError`. Inside, a `Page` handle has `write`,
  `print` (wrapping), `setCursorPos`, `cursor` and `size`, so the "no page started" throws can't
  happen.
- `ink`, `paper`: the levels.

**Command** (command blocks; only wrapped when the server enables `enable_command_block`)

- `command`, `setCommand(command)`.
- `run`: fails with `CommandFailed { message: Option<string> }` when `runCommand` returns false.

**Computer** and **Turtle** (types `computer` and `turtle`, one interface)

- `id`, `label: Option<string>`, `isOn`.
- `turnOn`, `shutdown`, `reboot`.

**FluidStorage** (yielding calls)

- `tanks`: `ReadonlyArray<{ tank, name, amount }>`. tweaked.cc doesn't document a tank's fields
  beyond name and amount; treat anything else as unknown.
- `push` / `pull({ to: string | FluidStorage, limit?, fluid? })`: the amount moved.

**EnergyStorage** (yielding calls)

- `energy`, `capacity`, in FE. (tweaked.cc notes throughput can't be measured.)

## Phases

0. **Spike: confirm the unknowns.** Done. `HeadlessComputer.java` gained `--peripherals`: the
   monitor on top plus fakes for a chest (left, main-thread methods), a loopback modem (right), a
   speaker with an 8-note limit and a one-call audio buffer (back), a loopback redstone relay
   (bottom) and a drive with a mounted floppy (front, main-thread methods). It also gained
   `--detach side@ms,...` and a real main thread. `runOnCraftOS` takes `peripherals` and `detach`.
   Results: Findings 1 and 3-5.
1. **Yielding calls in the toolchain.** Done. `__cc:run(fn, ok, fail)` in the prelude runs `fn` in
   its own coroutine and resumes it with matching events (and `terminate`) after their listeners,
   as CC's `parallel` does; pending jobs keep the loop alive. `Raw.call` in `@cc-effect/cc` wraps
   it with `Effect.callback`. The spike now shows 17/17 chars and the timer firing through
   `Raw.call`. Results: Findings 6.
2. **Core.** Done. `internal/api.ts`, errors, `Peripheral` (kind, find, findAll, wrap, Service, generic,
   reconnecting), typed attach/detach. Widen `CcRuntime.runMain`: an optional `{ layer }` whose
   layers may depend on `Term`, so `runMain(program, { layer: Storage.layer() })` works and a
   service nobody provided is a type error at `runMain`. Type test included.
3. **Monitor.** Done. Rebuild `Term.layerMonitor` (now `monitorTerm({ name?, textScale? })`, next to the `Monitor` kind so the `Term` namespace stays small) and `UiRuntime`'s monitor lookup on
   it, removing the duplicated `namedMonitor`. The old `Peripheral.monitor` and `find(string)` go
   away (the package is private).
4. **Inventory**: the first real user of yielding calls. Done.
5. **Modem and WiredModem.** Done.
6. **Speaker, RedstoneRelay (+ `Redstone.local`), Drive.** Done.
7. **Printer, Command, Computer/Turtle, FluidStorage, EnergyStorage.** Done.
8. **Craftos fixture tests** per kind against the fakes (Phase 0's set grows to cover phase 7),
   and an `examples/storage` program (inventory, modem and monitor). Done: the fixtures are in
   `packages/toolchain/fixtures/peripherals/`, and `--peripherals more` attaches a printer, command
   block, neighbouring computer, fluid tank and energy cell.

## As built

Where the code differs from the plan above, and why:

- **`monitorTerm`, not `Term.layerMonitor`.** A namespace (`Term`) used through the package index
  is kept whole by the shaker, so `layerMonitor` there pulled the peripheral code and `Stream` into
  every program. It lives next to the `Monitor` kind instead.
- **The shaker follows `export * from`.** A field a barrel doesn't set is looked up in the modules
  it re-exports, keeping only those that provide it. Without this, every program carried every
  kind; `examples/hello` stays at 268 KB.
- **No `Stream<void>`.** A Lua table can't hold `nil`, so a stream of `undefined` loses every
  element. Change streams carry values: `Monitor.resizes` the new size, `Drive.changes`
  `"inserted" | "ejected"`, redstone `changes` `true`.
- **`RedstoneSides<E>`** is the interface the relay and `Redstone.local` share (`Redstone` is the
  namespace). Analog levels outside 0..15 fail with `RedstoneLevelError` before CC is called.
- **`Speaker.playAudio`** waits for `speaker_audio_empty` with a 1 second fallback, in case the
  event came between the refused call and the wait.
- **Modem channels are refcounted per modem**, so two streams on one channel share it, and it
  closes when the last one ends.

## Out of scope for this pass

Turtle and pocket APIs other than the
`turtle` peripheral type.

## Reference: tweaked.cc facts the plan relies on

- Modem channels 0..65535, at most 128 open. `getNamesRemote`, `isPresentRemote`,
  `getTypeRemote`, `hasTypeRemote`, `getMethodsRemote`, `callRemote` and `getNameLocal` exist only on
  wired modems.
- `modem_message`: side, channel, replyChannel, message, distance (nil across dimensions).
- `monitor_touch`: side, x, y. `monitor_resize`: side. `speaker_audio_empty`: name.
  `disk` / `disk_eject`: side. `peripheral_detach`: side. `redstone`: no parameters.
- Monitor `setTextScale`: multiple of 0.5 in 0.5..5, throws otherwise.
- Inventory `list()` is sparse, keyed by slot; `getItemDetail` returns nil for an empty slot and
  throws on an out-of-range slot; `pushItems`/`pullItems` throw if the target is missing or not an
  inventory, and need both inventories on the same network.
- Speaker: `playNote` false at 8 notes per tick, pitch 0..24, volume 0..3; `playSound` false if
  another sound started this tick; `playAudio` takes samples -128..127 at 48 kHz, false when its
  single-call buffer is full (wait for `speaker_audio_empty`). Instruments: harp, basedrum, snare,
  hat, bass, flute, bell, guitar, chime, xylophone, iron_xylophone, cow_bell, didgeridoo, bit,
  banjo, pling.
- Redstone relay (1.114+): sides top, bottom, left, right, front, back; analog 0..15, throws
  otherwise; bundled values are colour bitmasks.
- Drive: `getAudioTitle` returns false with no disk, nil with no audio; `getMountPath` and
  `getDiskID` can be nil.
- Printer: `newPage` and `endPage` return booleans; `write`, `getCursorPos`, `setCursorPos`,
  `getPageSize`, `setPageTitle` and `endPage` throw when no page is started; `write` also throws on
  values not convertible to string.
- Command: `runCommand` returns `boolean, string | nil`.
- Computer: types `computer` and `turtle`; `getLabel` can be nil; no methods take arguments.
  Nothing documented for pocket computers.
- Fluid storage (1.94+): `tanks()` is sparse; `pushFluid(toName, limit?, fluidName?)` and
  `pullFluid(fromName, limit?, fluidName?)` return the amount moved and throw if the other side is
  missing or not a fluid container; same wired network required.
- Energy storage (1.94+): `getEnergy`, `getEnergyCapacity` in FE.
- Item details (`getItemDetail`): `name`, `count`, `nbt?`, `displayName`, `lore?: string[]`,
  `maxCount`, `tags: { [tag]: true }`, `itemGroups?: { id, displayName }[]`, `damage?`,
  `maxDamage?`, `durability?` (0..1), `unbreakable?`, `enchantments?: { name, displayName, level }[]`,
  `potionEffects?: { name, displayName, duration?, potency? }[]`, `mapColour?`/`mapColor?`. Later
  versions add fields (item groups 1.100.9; map colour and potions 1.117.0), so treat all but
  `name`, `count`, `displayName`, `maxCount` and `tags` as optional. We expose `tags` as
  `ReadonlyArray<string>`.
