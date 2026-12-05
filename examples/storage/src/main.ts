import { CcRuntime, Inventory, Modem, Peripheral, Term, monitorTerm } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import type { ModemMessage } from "@cc-effect/cc";

const CHANNEL = 7;

class Network extends Peripheral.Service<Network>()("Network", Modem) {}

const totals = Effect.gen(function* () {
  const inventories = yield* Peripheral.findAll(Inventory);

  const lists = yield* Effect.forEach(inventories, (inventory) => inventory.list, {
    concurrency: "unbounded",
  });

  const counts = new Map<string, number>();

  for (const stack of lists.flat()) {
    counts.set(stack.name, (counts.get(stack.name) ?? 0) + stack.count);
  }

  return { inventories: inventories.length, counts };
});

const shortName = (item: string) => item.slice(item.indexOf(":") + 1).replaceAll("_", " ");

const board = Effect.gen(function* () {
  const screen = yield* Term.Term;
  const { width, height } = yield* screen.size;
  const { inventories, counts } = yield* totals;

  yield* screen.clear;

  yield* screen.print(`Storage: ${inventories} inventories`).pipe(screen.withColours({ text: "yellow" }));

  const top = [...counts].toSorted(([, a], [, b]) => b - a).slice(0, height - 1);

  for (const [item, count] of top) {
    const amount = `${count}`;

    yield* screen.print(
      `${shortName(item)
        .slice(0, width - amount.length - 1)
        .padEnd(width - amount.length)}${amount}`,
    );
  }
});

const display = board.pipe(
  Effect.repeat(Schedule.spaced("5 seconds")),
  Effect.provide(monitorTerm({ textScale: 0.5 })),
  Effect.catchTag("PeripheralNotFound", () => Effect.repeat(board, Schedule.spaced("5 seconds"))),
);

const itemOf = (payload: unknown) =>
  typeof payload === "object" && payload !== null && "item" in payload && typeof payload.item === "string"
    ? payload.item
    : undefined;

const answer = (message: ModemMessage) =>
  Effect.gen(function* () {
    const modem = yield* Network;
    const item = itemOf(message.payload);

    if (item === undefined) {
      return;
    }

    const { counts } = yield* totals;

    yield* modem.transmit({ channel: message.replyChannel, payload: { item, count: counts.get(item) ?? 0 } });

    yield* Effect.log(`${item}: ${counts.get(item) ?? 0}`);
  });

const serve = Effect.gen(function* () {
  const modem = yield* Network;

  yield* Effect.log(`answering on channel ${CHANNEL}`);

  yield* modem.messages(CHANNEL).pipe(Stream.runForEach(answer));
});

const program = Effect.all([display, serve], { concurrency: "unbounded", discard: true });

CcRuntime.runMain(program, { layer: Network.layer() });
