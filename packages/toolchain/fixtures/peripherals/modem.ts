import { CcRuntime, Modem, Peripheral, WiredModem } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type { ModemMessage } from "@cc-effect/cc";
import { outcome, record } from "./trace.ts";

const shown = (messages: ReadonlyArray<ModemMessage>) =>
  messages
    .map(
      (m) =>
        `${m.channel}/${m.replyChannel}:${textutils.serialise(m.payload, { compact: true })}@${Option.getOrElse(m.distance, () => -1)}`,
    )
    .join(" ");

const program = Effect.gen(function* () {
  print("modem ready");

  const modem = yield* Peripheral.find(Modem);

  const raw = yield* Peripheral.generic(modem.name);

  const isOpen = (channel: number) =>
    outcome(raw.call("isOpen", channel), (values) => `${values[0] === true}`);

  yield* record(`isWireless: ${yield* outcome(modem.isWireless, (wireless) => `${wireless}`)}`);

  const first = yield* modem.messages(5).pipe(Stream.take(2), Stream.runCollect, Effect.forkChild);

  const second = yield* modem.messages(5).pipe(Stream.take(1), Stream.runCollect, Effect.forkChild);

  yield* Effect.sleep("100 millis");

  yield* record(`open while listening: ${yield* isOpen(5)}`);

  yield* modem.transmit({ channel: 5, replyChannel: 7, payload: { hello: "world" } });

  yield* modem.transmit({ channel: 6, payload: "not listening" });

  yield* Effect.sleep("100 millis");

  yield* record(`second: ${shown(yield* Fiber.join(second))}`);

  yield* record(`open with one stream left: ${yield* isOpen(5)}`);

  yield* modem.transmit({ channel: 5, payload: 42 });

  yield* record(`first: ${shown(yield* Fiber.join(first))}`);

  yield* record(`open after both: ${yield* isOpen(5)}`);

  yield* record(
    `messages(70000): ${yield* outcome(modem.messages(70_000).pipe(Stream.runDrain), () => "drained")}`,
  );

  yield* record(`transmit(-1): ${yield* outcome(modem.transmit({ channel: -1, payload: 1 }), () => "sent")}`);

  const tooMany = Stream.mergeAll(
    Array.from({ length: 129 }, (_, i) => modem.messages(1000 + i)),
    { concurrency: "unbounded" },
  );

  yield* record(`129 channels: ${yield* outcome(Stream.runDrain(tooMany), () => "drained")}`);

  yield* record(`open after 129: ${yield* isOpen(1000)}`);

  yield* record(`find(WiredModem): ${yield* outcome(Peripheral.find(WiredModem), (found) => found.name)}`);

  yield* record(
    `wrap(WiredModem, right): ${yield* outcome(Peripheral.wrap(WiredModem, "right"), (found) => found.name)}`,
  );
});

CcRuntime.runMain(program);
