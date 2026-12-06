# Plan: `@cc-effect/advanced-peripherals`

Status: blocks built 2026-12-05, turtle upgrades 2026-12-06; checked on headless CC against fakes
(`test/advanced.craftos.test.ts`, `test/automata.craftos.test.ts`); not yet tried in a Minecraft
world. Targets Advanced Peripherals 0.7 for Minecraft 1.21.1.

## Goal

Every Advanced Peripherals (AP) block and turtle upgrade gets a typed, Effect-ful handle, in the same style as
`@cc-effect/cc`'s peripherals: `Peripheral.kind`, calls as `Effect`s, events as `Stream`s, AP's
results decoded into typed objects, its failures typed.

## Decisions

- **Scope: every peripheral on 1.21.1.** Blocks: Chat Box, Player Detector, Energy Detector,
  Environment Detector, Inventory Manager, NBT Storage, Block Reader, Geo Scanner, ME Bridge, RS
  Bridge, Colony Integrator. Turtle-only upgrades: Compass, Chunky, and the Weak, End and Husbandry
  automata cores (and their overpowered versions). The turtle and pocket versions of blocks reuse
  the block's peripheral class and type, so the block kinds wrap them (`"left"`, `"right"`, `"back"`).
  Block methods that other handles already give (`isDimension`, `isMoon`, `isPlayerEquipped`,
  `isSpaceAvailable`, `getPlayer`, `list`) are left out.
- **Automata kinds follow AP's plugins.** `Automata` matches all six cores (Look, BlockHand,
  ItemSuck, Charging). `WeakAutomata` is `weak_automata` alone, since AP gives `feedSoul` to that
  exact class. `EndAutomata` and `HusbandryAutomata` each match their overpowered version too.
  `useOnBlock`, `useOnAnimal` and `feedSoul` return `consumed, result` on success, so they go
  through `interact` rather than `attempt`, which reads a string second value as a failure.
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
- Automata (tag `1.21.1-0.7.62b`):
  - operation names for `getOperationCooldown` and `ApCooldown`: `dig`, `useOnBlock`, `suck`,
    `accurePlace`, `useOnAnimal`, `captureAnimal`, `warp`
  - `lookAtBlock` gives `{ name, tags }`; `lookAtEntity`, `inspectAnimal` and `getCapturedAnimal`
    give AP's entity table (living: `health`, `maxHealth`, `lastDamageSource`; animals: `baby`,
    `inLove`, `aggressive`, `shareable` → `shearable`); `searchAnimals` adds relative `x`, `y`, `z`
  - "nothing there" reasons become `None`: `No block find`, `No entity find`, `Nothing found`
  - `chargeTurtle` gives `true, fuel`, or `false` when the item holds no energy (→ `None`)
  - `placeBlock` offsets are world axes, and it needs a Compass on the turtle
  - automata fuel is the turtle's own fuel
  - the Compass's only method is `getFacing`; the Chunky upgrade has none

## AP bugs worked around

- `InventoryManager.isWearing` compares against the wrong index and always returns false, so
  `isWearing` is computed from `getArmor`.
- RS `getAverageEnergyInput` always returns 0, so the RS Bridge doesn't expose it.
- `possibleInputs` on AE2 pattern inputs is a Java `Stream`, which likely arrives as `nil`;
  `PatternInput.options` falls back to the primary input.
- `estimateWarpCost` and `distanceToPoint` measure an unknown point as 0,0,0, so `warpCost` and
  `distanceTo` check `points` first and give `None`.
- `getCapturedAnimal` throws a NullPointerException when the core holds nothing; `captured` maps it
  to `None`.
- CC turns the same Java object into the same Lua table, so `textutils.serialise` of AP results
  needs `allow_repetitions`. `Lua.show` (used in "unexpected result" errors) does that, inside a
  `pcall`.

## Tests

- `packages/toolchain/headless/HeadlessComputer.java` has AP fakes, enabled by
  `--peripherals ap` (`craftos({ peripherals: "ap" })`): Chat Box with a 1 s cooldown, Player
  Detector, Environment Detector, Geo Scanner, and an ME Bridge with a crafting job object and
  `ae_crafting` events.
- `--peripherals automata` (`craftos({ peripherals: "automata" })`) attaches a Compass, a Weak, an
  End and an overpowered Husbandry core, and a Chunky upgrade. They're plain sides of a computer,
  since there's no headless turtle.
- `packages/advanced-peripherals/fixtures/advanced.ts` and `fixtures/automata.ts` drive them, and
  `test/advanced.craftos.test.ts` and `test/automata.craftos.test.ts` assert every traced line (and
  the Chat Box's output).
- `packages/advanced-peripherals/types/*.types.ts` are type-level tests (`@ts-expect-error`) for
  filter exclusivity, text colors, `tell` without `range` for components, armor slots, the ME
  and RS differences, and which automata cores have which methods.

## Still to check in a world

Every peripheral by hand on a 1.21.1 pack with AP, AE2 or RS, and MineColonies. In particular:

- the real shapes of patterns, cells, drives and colony data
- whether `chat` arrives once per Chat Box
- `CraftingJob` getters across a real AE2 job
- each automata core on a real turtle: entity tables, `placeBlock` with a Compass, warp costs,
  capturing and releasing an animal, and `getConfiguration`'s operation entries

The example is `examples/advanced-peripherals`: a chat bot with `!stock` and `!craft` on an ME
Bridge, plus join greetings.
