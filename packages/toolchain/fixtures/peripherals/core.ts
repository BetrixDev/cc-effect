import { CcRuntime, Monitor, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import { outcome, record } from "./trace.ts";

const Chest = Peripheral.kind("inventory", (device) => device);

class Screen extends Peripheral.Service<Screen>()("Screen", Monitor) {}

const program = Effect.gen(function* () {
  print("core ready");

  const screen = yield* Screen;

  yield* record(`Service layer: ${screen.name}`);

  yield* screen.term.print("from the Screen service");

  yield* record(`find(Monitor): ${yield* outcome(Peripheral.find(Monitor), (found) => found.name)}`);

  yield* record(
    `wrap(Monitor, left): ${yield* outcome(Peripheral.wrap(Monitor, "left"), (found) => found.name)}`,
  );

  yield* record(
    `wrap(Monitor, nowhere): ${yield* outcome(Peripheral.wrap(Monitor, "nowhere"), (found) => found.name)}`,
  );

  yield* record(
    `findAll(inventory): ${yield* outcome(Peripheral.findAll(Chest), (found) => found.map((chest) => chest.name).join(","))}`,
  );

  const generic = yield* Peripheral.generic("left");

  yield* record(`generic(left).types: ${generic.types.join(",")}`);

  yield* record(`generic(left).methods has list: ${String(generic.methods.includes("list"))}`);

  yield* record(
    `generic(left).call(size): ${yield* outcome(generic.call("size"), (values) => textutils.serialise(values, { compact: true }))}`,
  );

  yield* record(
    `generic(left).call(getItemDetail, 99): ${yield* outcome(generic.call("getItemDetail", 99), (values) => textutils.serialise(values, { compact: true }))}`,
  );

  const resized = yield* screen.resizes.pipe(Stream.take(1), Stream.runCollect, Effect.forkChild);

  yield* Effect.sleep("50 millis");

  yield* screen.setTextScale(2);

  const [size] = yield* Fiber.join(resized);

  yield* record(`resized to: ${size === undefined ? "nothing" : `${size.width}x${size.height}`}`);

  yield* record(
    `textScale after setTextScale(2): ${yield* outcome(screen.textScale, (scale) => `${scale}`)}`,
  );

  yield* Peripheral.detached.pipe(
    Stream.filter(({ name }) => name === "left"),
    Stream.take(1),
    Stream.runDrain,
  );

  yield* record(
    `after detach, generic(left).call(size): ${yield* outcome(generic.call("size"), (values) => textutils.serialise(values, { compact: true }))}`,
  );

  yield* record(
    `after detach, find(inventory): ${yield* outcome(Peripheral.find(Chest), (found) => found.name)}`,
  );
});

CcRuntime.runMain(program, { layer: Screen.layer() });
