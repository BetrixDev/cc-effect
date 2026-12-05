import { CcRuntime, Peripheral, Term, monitorTerm } from "@cc-effect/cc";
import * as Effect from "effect/Effect";

const board = Effect.gen(function* () {
  const screen = yield* Term.Term;
  const { width, height } = yield* screen.size;

  yield* screen.print(`Status (${width}x${height})`).pipe(screen.withColours({ text: "yellow" }));

  yield* screen.write("shielding: ");

  yield* screen.print("LOW").pipe(screen.withColours({ text: "red" }));

  yield* screen.print("A long line that is wider than the monitor wraps onto the next line by itself.");
});

const program = Effect.gen(function* () {
  yield* board.pipe(Effect.provide(monitorTerm()));

  yield* Peripheral.find(Peripheral.kind("printer", (device) => device)).pipe(
    Effect.catchTag("PeripheralNotFound", (e) => Effect.logWarning(`no ${e.type} attached`)),
  );

  return yield* new Peripheral.PeripheralNotFound({ type: "modem" });
});

CcRuntime.runMain(program);
