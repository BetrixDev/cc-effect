import {
  CcRuntime,
  Command,
  Computer,
  EnergyStorage,
  FluidStorage,
  Peripheral,
  Printer,
} from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { outcome, record } from "./trace.ts";

const text = (value: unknown) => `${value}`;

const printerChecks = Effect.gen(function* () {
  const printer = yield* Peripheral.find(Printer);

  yield* record(`levels: ${yield* printer.ink} ink, ${yield* printer.paper} paper`);

  const printed = printer.page("Report")((page) =>
    Effect.gen(function* () {
      const { width, height } = yield* page.size;

      yield* page.print("The quick brown fox jumps over the lazy dog");

      const after = yield* page.cursor;

      yield* page.write("end");

      const last = yield* page.cursor;

      return `${width}x${height}, print -> ${after.x},${after.y}, write -> ${last.x},${last.y}`;
    }),
  );

  yield* record(`page: ${yield* outcome(printed, (shown) => shown)}`);

  const unavailable = yield* Effect.flip(printer.page()(() => Effect.void));

  yield* record(
    `unavailable: ${unavailable._tag === "PrinterUnavailable" ? `ink ${unavailable.ink}, paper ${unavailable.paper}` : unavailable._tag}`,
  );
});

const commandChecks = Effect.gen(function* () {
  const block = yield* Peripheral.find(Command);

  yield* block.setCommand("say hi");

  yield* record(`command: ${yield* block.command}`);

  yield* record(`run say: ${yield* outcome(block.run, () => "ran")}`);

  yield* block.setCommand("bogus");

  const failed = yield* Effect.flip(block.run);

  yield* record(
    `run bogus: ${failed._tag === "CommandFailed" ? `CommandFailed ${Option.getOrElse(failed.message, () => "-")}` : failed._tag}`,
  );
});

const computerChecks = Effect.gen(function* () {
  const neighbour = yield* Peripheral.find(Computer);

  yield* record(`computer: #${yield* neighbour.id} ${Option.getOrElse(yield* neighbour.label, () => "-")}`);

  yield* record(`isOn: ${yield* neighbour.isOn}`);

  yield* neighbour.turnOn;

  yield* record(`isOn after turnOn: ${yield* neighbour.isOn}`);

  yield* neighbour.shutdown;

  yield* record(`isOn after shutdown: ${yield* neighbour.isOn}`);
});

const storageChecks = Effect.gen(function* () {
  const tank = yield* Peripheral.find(FluidStorage);

  yield* record(`tanks: ${(yield* tank.tanks).map((t) => `${t.tank}=${t.name}x${t.amount}`).join(",")}`);

  yield* record(`push 1000: ${yield* outcome(tank.push({ to: tank, limit: 1000 }), text)}`);

  yield* record(
    `pull lava: ${yield* outcome(tank.pull({ from: tank.name, fluid: "minecraft:lava" }), text)}`,
  );

  yield* record(`push to nowhere: ${yield* outcome(tank.push({ to: "nowhere" }), text)}`);

  const cell = yield* Peripheral.find(EnergyStorage);

  yield* record(`energy: ${yield* cell.energy}/${yield* cell.capacity}`);
});

const program = Effect.gen(function* () {
  print("more ready");

  yield* printerChecks;

  yield* commandChecks;

  yield* computerChecks;

  yield* storageChecks;
});

CcRuntime.runMain(program);
