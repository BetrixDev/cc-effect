# Plan: `@cc-effect/advanced-peripherals`

Status: built 2026-12-05, checked on headless CC against fakes (`test/advanced.craftos.test.ts`);
not yet tried in a Minecraft world. Targets Advanced Peripherals 0.7 for Minecraft 1.21.1.

## Goal

Every Advanced Peripherals (AP) block gets a typed, Effect-ful handle, in the same style as
`@cc-effect/cc`'s peripherals: `Peripheral.kind`, calls as `Effect`s, events as `Stream`s, AP's
results decoded into typed objects, its failures typed.

## Decisions

- **Scope: block peripherals on 1.21.1.** Chat Box, Player Detector, Energy Detector, Environment
  Detector, Inventory Manager, NBT Storage, Block Reader, Geo Scanner, ME Bridge, RS Bridge, Colony
  Integrator. Turtle upgrades and automata come later.
- **Decoding: plain decoders, not Schema.** `@cc-effect/cc` now exports a public `Lua` namespace
  (`Lua.at`, `Lua.array`, `Lua.dict`, `Lua.literal`, `Lua.position`, ...). It is built from
  `internal/decode.ts`, `decoders.ts` and `shapes.ts`, so other packages wrap peripherals the same
  way. Required fields are strict, sometimes-present ones are `Option`, and every decoded table keeps
  `raw`.
- **Failures.** AP's `nil, reason` returns become `ApError { peripheral, method, reason: ApReason }`.
  `"<op> is on cooldown"` becomes `ApCooldown { operation }`, so callers can retry on it alone.
  `ApReason` lists the known constants, plus `string & {}`. "Nothing matched" reasons (`NOT_FOUND`,
  `NO_PATTERN_FOUND`) become `Option.none` where a lookup is the point (`get`, `pattern`,
  `craftingJob`).
- **Bridges share one builder** (`internal/bridge.ts`), split by resource: `items`, `fluids`,
  `chemicals`. Types keep what each mod can't do out of the API: `me.chemicals` has no
  `craft`/`craftable`, and only ME crafts take `{ cpu }`.
- **Crafting jobs.** AP returns a Java object whose `@LuaFunction` methods arrive as a table of
  functions, called with `.` (`this: void`). `CraftingJob.status` reads every getter in one
  `Raw.call`. `await` loops on status, racing the bridge's own `<prefix>_crafting` event for that id
  against a poll timeout (default 2 s).
- **Rich text is typed.** `TextComponent` covers Minecraft JSON text (named or hex colors, click and
  hover events). It is serialized with `textutils.serialiseJSON(x, { unicode_strings = true })`,
  which gives pure-ASCII JSON. Plain sends pass `utf8Support = true`.

## Confirmed against AP's source (1.21.1 branch)

- AP 0.7 for 1.21.1 has **no Redstone Integrator or AR Controller**, so they were dropped.
- Crafting events are `ae_crafting` (not `me_crafting`) and `rs_crafting`, with
  `(error, id, message)`. Messages: `CALCULATION_STARTED`, `CRAFTING_STARTED`, `MISSING_ITEMS`,
  `JOB_DONE`, `JOB_CANCELED`, `UNKNOWN_ERROR`, `NOT_CRAFTABLE`.
- Event payloads:
  - `chat(username, message, uuid, isHidden, utf8bytes)`
  - `playerJoin` and `playerLeave(username, dimension)`
  - `playerChangedDimension(username, from, to)`
  - `playerClick(username, attachmentName)`
- `chat`, `playerJoin`, `playerLeave`, `playerChangedDimension` and the crafting events are queued
  once per attached block of that kind. The docs say so.
- Tags are lists of `"<registry>/<tag>"` strings. Stack `count` is a number (mB for fluids and
  chemicals). In a filter, a `name` starting with `#` is a tag. Generic filters
  (`isCraftable`, `isCrafting`, `cancelCraftingTasks`, `getPatterns`) take a `type` field.
- Positional arguments can't hold `nil` in the middle, so callers fill AP's defaults: `""` prefix,
  `"[]"` brackets, `""` bracket color, `-1` range.
- Shapes that differ from the docs, as decoded:
  - colonies: `isChild` → `age`, `isWorking` → `isUnderConstruction`, `desc` → `description`,
    `needs`/`needed`
  - RS drives: `access_type` → `accessType`
  - crafting tasks: `bridge_id` → `jobId`
  - the "Moon.exe" easter egg → `moonPhase` `None`
- A Player Detector throws a NullPointerException for an unknown player; that maps to `None`.

## AP bugs worked around

- `InventoryManager.isWearing` compares against the wrong index and always returns false, so
  `isWearing` is computed from `getArmor`.
- RS `getAverageEnergyInput` always returns 0, so the RS Bridge doesn't expose it.
- `possibleInputs` on AE2 pattern inputs is a Java `Stream`, which likely arrives as `nil`;
  `PatternInput.options` falls back to the primary input.
- CC turns the same Java object into the same Lua table, so `textutils.serialise` of AP results
  needs `allow_repetitions`. `Lua.show` (used in "unexpected result" errors) does that, inside a
  `pcall`.

## Tests

- `packages/toolchain/headless/HeadlessComputer.java` has AP fakes, enabled by
  `--peripherals ap` (`craftos({ peripherals: "ap" })`): Chat Box with a 1 s cooldown, Player
  Detector, Environment Detector, Geo Scanner, and an ME Bridge with a crafting job object and
  `ae_crafting` events.
- `packages/advanced-peripherals/fixtures/advanced.ts` drives them, and
  `test/advanced.craftos.test.ts` asserts every traced line and the Chat Box's output.
- `packages/advanced-peripherals/types/*.types.ts` are type-level tests (`@ts-expect-error`) for
  filter exclusivity, text colors, `tell` without `range` for components, armor slots, and the ME
  and RS differences.

## Still to check in a world

Every peripheral by hand on a 1.21.1 pack with AP, AE2 or RS, and MineColonies. In particular:

- the real shapes of patterns, cells, drives and colony data
- whether `chat` arrives once per Chat Box
- `CraftingJob` getters across a real AE2 job

The example is `examples/advanced-peripherals`: a chat bot with `!stock` and `!craft` on an ME
Bridge, plus join greetings.
