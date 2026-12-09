# Plan: `@cc-effect/create`

Status: built 2026-12-08; checked on headless CC against fakes (`test/create.craftos.test.ts`,
`--peripherals create` and `create-logistics`); not yet tried in a Minecraft world. Targets Create 6.0.7–6.0.10 for Minecraft 1.21.1
(NeoForge), and Create: Tweaked Controllers 1.2.7 for 1.21.1. Every shape below was read from the
source, not the wiki: Create at tag `mc1.21.1-6.0.10` (`compat/computercraft/**`), and Tweaked
Controllers on branch `dev-1.21` (`compat/ComputerCraft/**`).

## Goal

Every ComputerCraft peripheral Create adds gets a typed, Effect-ful handle, in the same style as
`@cc-effect/cc` and `@cc-effect/advanced-peripherals`: `Peripheral.kind`, calls as `Effect`s,
events as `Stream`s, results decoded with the `Lua` decoders, failures typed. The Tweaked Lectern
Controller lives in the same package as its own module.

## What exists

Create's API hasn't changed since 6.0.7, apart from `setCursorPos` now throwing on positions below 1.
Every Create peripheral extends `SyncedPeripheral`. Its events are queued as
`(event, attachmentName, ...args)`, so they can be filtered per block.

| Area | Type | Methods | Events |
| --- | --- | --- | --- |
| Kinetics | `Create_Speedometer` | `getSpeed` | `speed_change(speed)` (0 when overstressed) |
| | `Create_Stressometer` | `getStress`, `getStressCapacity` | `stress_change(stress, capacity)`, `overstressed()` |
| | `Create_RotationSpeedController` | `setTargetSpeed(int)`, `getTargetSpeed` | |
| | `Create_CreativeMotor` | `setGeneratedSpeed(int)`, `getGeneratedSpeed` | |
| | `Create_SequencedGearshift` | `rotate(deg, mod?)`, `move(m, mod?)`, `isRunning` | |
| | `Create_Sticker` | `isExtended`, `isAttachedToBlock`, `extend`, `retract`, `toggle` (→ bool) | |
| Display | `Create_DisplayLink` | term-like: `setCursorPos`, `getCursorPos`, `getSize`, `isColo(u)r`, `write`, `writeBytes`, `clearLine`, `clear`, `update` | |
| | `Create_NixieTube` | `setText(text, colour?)`, `setTextColo(u)r`, `setSignal(first?, second?)` | |
| Trains | `Create_Station` | assembly (`assemble`, `disassemble`, `setAssemblyMode`, `isInAssemblyMode`), names, `isTrainPresent/Imminent/Enroute`, `hasSchedule`, `getSchedule`, `setSchedule`, `canTrainReach(glob)`, `distanceTo(glob)` | `train_imminent`, `train_arrival`, `train_departure` (trainName) |
| | `Create_Signal` | `getState`, `isForcedRed`, `setForcedRed`, `listBlockingTrainNames`, `getSignalType`, `cycleSignalType` | `train_signal_state_change(state)` |
| | `Create_TrainObserver` | `isTrainPassing`, `getPassingTrainName` | `train_passing(name)`, `train_passed(name)` |
| Logistics | `Create_Packager`, `Create_Repackager` | `makePackage`, `list`, `getItemDetail`, `getAddress`, `setAddress(addr?)`, `getPackage` | `package_created`, `package_received` (package); repackager adds `package_repackaged(package, count)` |
| | `Create_Frogport`, `Create_Postbox` | `get/setAddress`, `get/setConfiguration`, `list`, `getItemDetail` | `package_sent`, `package_received` (package) |
| | `Create_StockTicker` | `stock(detailed?)`, `getStockItemDetail`, `requestFiltered(address, ...filters)`, `list`, `getItemDetail` (payments) | |
| | `Create_RedstoneRequester` | `request`, `setRequest(...9)`, `setCraftingRequest(count, ...9)`, `getRequest`, `get/setConfiguration`, `get/setAddress` | |
| | `Create_TableClothShop` | `isShop`, `get/setAddress`, `get/setPriceTagItem`, `get/setPriceTagCount`, `get/setWares(...9)` | |
| Controllers | `tweaked_controller` | `hasUser`, `getUserUUID`, `getButton(1–15)`, `getAxis(1–6)`, `setFullPrecision`, `isFullPrecision` | `controller_start_using(uuid)`, `controller_stop_using(uuid)` |

## Quirks found in the source

These decide how the API is shaped.

- **Attaching a computer changes the block.** Create shows a "controlled by computer" screen in
  place of the block's own UI. A Nixie Tube row goes blank on first attach and goes back to its
  redstone display on last detach. A Packager forgets a computer-set address on every attach and
  detach. The docs should say so.
- **Tweaked Controller events carry no attachment name**, only `(uuid | nil)`, unlike every Create
  event. With two controllers on one computer you can't tell which one fired. A stream per handle
  has to fall back to polling `hasUser`, or document the limitation.
- **Controller input has no events.** Buttons and axes have to be polled. Sticks range from -1 to 1.
  Triggers range from 0 to 1 in both precisions: the client clamps them to 0–1 before sending
  (`TweakedControlsUtil`), so nothing needs normalizing.
- **Station errors are thrown strings**, not `nil, reason`: "station is not connected to a
  track", "there is no train present", "station must be in assembly mode", and so on.
  `canTrainReach` and `distanceTo` return `value, "cannot-reach" | "no-target"`. Destinations are
  globs (`*`).
- **Schedules go through NBT.** Keys are converted from CamelCase to snake_case on the way out and
  back on the way in. Enums are stored as ordinals, and conditions are a list of OR-groups of AND
  lists. Round-trip risk: `snakeCaseToCamelCase` also rewrites item component keys
  (`minecraft:custom_name` → `minecraft:customName`) in item-threshold filters, and it forces any key
  named `count` to a byte. A typed `Schedule` builder (instructions `destination`, `rename`,
  `throttle`, `package_delivery`, `package_retrieval`; conditions `delay`, `time_of_day`,
  `item_threshold`, `fluid_threshold`, `redstone_link`, `player_count`, `idle`, `unloaded`,
  `powered`) is the biggest win in the package. Keep a raw escape hatch for addon instructions.
- **Typos are part of the API.** Frogport and Postbox configurations are `"send_recieve"` and
  `"send"`. `getConfiguration` returns `nil` when the port has no target, and
  `setConfiguration` returns `false` in that case. Expose `"sendReceive"` and map it.
- **Display Link** `getSize()` returns **rows, columns** (the reverse of `term`), and text only
  shows after `update()`. The cursor is shared by every computer attached to the link. Writes are
  ASCII-only bytes decoded as UTF-8.
- **Sequenced Gearshift** uses the absolute value of the amount. The modifier sets direction and
  speed: `2` forward fast, `1` forward, `-1` back, `-2` back fast. It runs asynchronously, so
  `rotate`/`move` should return an Effect that waits on `isRunning`, plus a fire-and-forget version.
- **Nine-slot positional calls** (`setRequest`, `setCraftingRequest`, `setWares`) treat `nil` as an
  empty slot. A TSTL array can't hold a hole safely (`#` is undefined on it), so callers write
  `false` for an empty slot, and the call is made with `table.unpack(args, 1, 9)`.
- **Packages are Java objects**, not plain tables, like AP's crafting job: `getAddress`,
  `setAddress` (only while still held by the packager, see `isEditable`), `list`, `getItemDetail`,
  `getOrderData` → order object (`getOrderID`, `getIndex`, `isFinal`, `getLinkIndex`,
  `isFinalLink`, `list`, `getItemDetail`, `getCrafts`). Create also adds a `package` field to CC's
  item details for package items, so generic inventories return the same object.
- **Stock Ticker filters** are a small DSL that maps to a typed builder: field equality, `_op`
  (`not`, `any`, `all`, `type`, `>`, `>=`, `<`, `<=`, `==`, `~=`, `glob`, `regex`), `_mode` on lists
  and maps (`exact`, `contains`, `contained`), and `_requestCount`. A name without a namespace gets
  `minecraft:` added. It returns the number of items sent.
- **Ranges are enforced in Lua**: Nixie `setSignal` takes `r/g/b` 0–255, `glowWidth/Height` 1–4 and
  `blink*` 0–255, and a colour is a `DyeColor` name (`grey` is accepted). A price tag count is
  clamped to 1–100, and a request count must be at most 256. Validate before calling, so the error
  is typed rather than a `LuaException`.
- `getSignalType` returns `ENTRY_SIGNAL | CROSS_SIGNAL`, and `getState` returns
  `RED | YELLOW | GREEN | INVALID`. They're uppercase enum names, so decode them as literals.
- `Stressometer` events and `Speedometer` events fire only while a computer is attached, which is
  always true for us. Speed setters take an int; getters return a float.

## Decisions (as built)

1. **Scope: all 19 Create peripherals plus the Tweaked Controller**, in `kinetics/`, `display/`,
   `trains/`, `logistics/`, `controller/`, with shared code in `internal/`. Every kind is built with
   `createKind`, which wraps the device so a thrown Create message becomes `CreateError`.
2. **Typed schedules.** `Instruction` and `Condition` are tagged unions, encoded to the snake_case
   table Create reads (`internal/schedule.ts`) and decoded back; anything from another mod is
   `Other { id, data }`, which round-trips. A read schedule keeps `raw` and `progress`. Schedules
   are built with `TrainSchedule.loop`/`once`, `Stop` and `Wait` (`trains/schedule/`): `Stop.at(...)
   .until(a.and(b).or(c))`, `and` binding tighter, so a chain is already Create's OR-of-AND groups.
   Only stops that can wait have `until`. Durations take `Duration.Input`, stored in the coarsest
   exact unit. Chosen over a method chain and pipeable functions (2026-12-08). The builder is
   named `TrainSchedule`, not `Schedule`, so it doesn't clash with `effect/Schedule`.
3. **Errors: one `CreateError` with a typed `reason`** (`CreateReason` lists Create's messages word
   for word), like AP's `ApError`, not a tag per message. Range checks fail with
   `CreateInvalidArgument` before any call. "Nothing there" is an `Option` instead: no train
   (`trainName`, `schedule`), no schedule, no held package, an empty slot.
4. **Controller:** `states` polls every tick (one `Raw.call` reads all 15 buttons and 6 axes),
   emits on change, applies a 0.05 deadzone and turns full precision on; `buttonEvents` derives
   `Pressed`/`Released`; `uses` is global, as the mod's events carry no attachment name.
5. **Sequenced Gearshift:** a signed amount (negative turns back), `fast`, and waits on `isRunning`
   unless `wait: false`.
6. **Display Link:** `write` sends `writeBytes` with a byte table when the text isn't ASCII, so
   UTF-8 shows; `show(lines)` clears, writes each row and updates.
7. **Versions:** Create 6.0.7+ on 1.21.1; no detection, since the API is unchanged across
   6.0.7–6.0.10.
8. **Headless fakes:** `--peripherals create` (speedometer, stressometer, speed controller,
   sequenced gearshift, station, signal) and `create-logistics` (display link, stock ticker,
   packager with package and order objects, redstone requester, tweaked controller, nixie tube),
   both on all six sides with no monitor. The station fake applies Create's key renaming, so the
   test checks the schedule exactly as Create would store it.

## Still to check in a world

- A schedule round-trip with an item-threshold condition (components keys get renamed).
- The Display Link `getSize` order on a Display Board and on a sign.
- Whether `StockTicker.getTarget()` (the payments inventory) makes CC attach generic inventory
  methods to it.
- Package events carrying package objects, and `getOrderData` on a real order.
- Gamepad axis signs (up is negative on most gamepads) and the deadzone default.
- That `setItems`/`setWares` with `false` slots reach Create as empty slots (9 arguments, trailing
  `nil`s counted).
