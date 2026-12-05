import { CcRuntime, Events, Raw } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

const show = (value: unknown) => textutils.serialise(value, { compact: true });

const invoke = (name: string, method: string, ...args: ReadonlyArray<unknown>) => {
  const [value] = peripheral.call(name, method, ...args);

  return show(value);
};

const outcome = (f: () => string) =>
  Raw.call(f).pipe(
    Effect.map((value) => `ok ${value}`),
    Effect.catchTag("RawCallError", (e) => Effect.succeed(`error ${e.message}`)),
  );

const probe = (label: string, f: () => string) =>
  Effect.flatMap(outcome(f), (result) => record(`${label}: ${result}`));

const now = () => os.epoch("utc");

const ticksSinceStart = () => Math.round(os.clock() / 0.05);

const firstEvent = (name: string) =>
  Events.stream(name).pipe(Stream.take(1), Stream.runCollect, Effect.forkChild);

const fakesBehave = Effect.gen(function* () {
  yield* record(`types ${show([peripheral.getType("left")])}`);

  yield* record(`hasType left inventory: ${String(peripheral.hasType("left", "inventory"))}`);

  yield* probe("chest.size", () => invoke("left", "size"));

  yield* probe("chest.list", () => invoke("left", "list"));

  yield* probe("chest.getItemDetail(2)", () => invoke("left", "getItemDetail", 2));

  yield* probe("chest.getItemDetail(99)", () => invoke("left", "getItemDetail", 99));

  yield* probe("chest.pushItems(nowhere)", () => invoke("left", "pushItems", "nowhere", 1));

  yield* probe("modem.open(70000)", () => invoke("right", "open", 70_000));

  const message = yield* firstEvent("modem_message");

  yield* Effect.sync(() => {
    invoke("right", "open", 5);

    invoke("right", "transmit", 5, 6, { hello: "world" });
  });

  const [messageEvent] = yield* Fiber.join(message);

  yield* record(`modem_message: ${show(messageEvent)}`);

  const notes = yield* Effect.sync(() =>
    Array.from({ length: 40 }, () => invoke("back", "playNote", "harp")),
  );

  yield* record(`speaker.playNote: first refused after ${notes.indexOf("false")} notes`);

  const audioEmpty = yield* firstEvent("speaker_audio_empty");

  const samples = Array.from({ length: 4800 }, () => 0);

  yield* probe(
    "speaker.playAudio x2",
    () => `${invoke("back", "playAudio", samples)},${invoke("back", "playAudio", samples)}`,
  );

  const [audioEmptyEvent] = yield* Fiber.join(audioEmpty);

  yield* record(`speaker_audio_empty: ${show(audioEmptyEvent)}`);

  const redstone = yield* firstEvent("redstone");

  yield* Effect.sync(() => invoke("bottom", "setOutput", "top", true));

  yield* Fiber.join(redstone);

  yield* probe("relay.getInput(top) after setOutput", () => invoke("bottom", "getInput", "top"));

  yield* probe("relay.setAnalogOutput(16)", () => invoke("bottom", "setAnalogOutput", "top", 16));

  yield* probe("drive.getDiskLabel", () => invoke("front", "getDiskLabel"));

  yield* probe("drive.getMountPath", () => invoke("front", "getMountPath"));

  yield* probe("drive.getAudioTitle", () => invoke("front", "getAudioTitle"));
});

const CALLS = 40;

const listsWithTimerDue = (label: string, lists: Effect.Effect<void, Raw.RawCallError>) =>
  Effect.gen(function* () {
    let timerFired = false;

    yield* Effect.sleep("300 millis").pipe(
      Effect.andThen(
        Effect.sync(() => {
          timerFired = true;
        }),
      ),
      Effect.forkChild,
    );

    yield* Effect.yieldNow;

    yield* lists;

    yield* Effect.sleep("400 millis");

    yield* record(`300 ms timer due during ${label} fired: ${String(timerFired)}`);
  });

const bareLists = Effect.sync(() => {
  for (let i = 0; i < CALLS; i++) {
    invoke("left", "list");
  }
});

const rawLists = Effect.forEach(
  Array.from({ length: CALLS }, (_, i) => i),
  () => Raw.call(() => invoke("left", "list")),
  { discard: true },
);

const callUntilGone = (label: string, side: string, f: () => string) =>
  Effect.gen(function* () {
    const results: Array<string> = [];

    for (let i = 0; i < 80; i++) {
      const present = peripheral.isPresent(side);
      const result = yield* outcome(f);
      const gone = result === "ok nil" || result.startsWith("error");
      const shown = present && gone ? `${result} (was present)` : result;

      if (results.at(-1) !== shown) {
        results.push(shown);
      }

      if (gone) {
        break;
      }
    }

    yield* record(`${label}: ${results.join(" -> ")}`);
  });

const itemDetail = (slot: number) => Raw.call(() => invoke("left", "getItemDetail", slot));

const benchmark = Effect.gen(function* () {
  const n = 1000;

  let start = now();

  yield* Effect.sync(() => {
    for (let i = 0; i < n; i++) {
      invoke("bottom", "getInput", "top");
    }
  });

  const bare = now() - start;

  start = now();

  for (let i = 0; i < n; i++) {
    yield* Effect.sync(() => invoke("bottom", "getInput", "top"));
  }

  const sync = now() - start;

  start = now();

  for (let i = 0; i < n; i++) {
    yield* Raw.call(() => invoke("bottom", "getInput", "top"));
  }

  const raw = now() - start;

  yield* record(`relay.getInput x${n} (ms real): bare ${bare}, Effect.sync ${sync}, Raw.call ${raw}`);

  const slots = Array.from({ length: 27 }, (_, i) => i + 1);

  let from = ticksSinceStart();

  yield* Effect.forEach(slots, itemDetail, { discard: true });

  const sequential = ticksSinceStart() - from;

  from = ticksSinceStart();

  yield* Effect.forEach(slots, itemDetail, { discard: true, concurrency: "unbounded" });

  const concurrent = ticksSinceStart() - from;

  yield* record(`chest.getItemDetail x27 (ticks): sequential ${sequential}, concurrent ${concurrent}`);
});

const program = Effect.gen(function* () {
  print("spike ready");

  const received: Record<string, number> = {};

  yield* Events.stream("char").pipe(
    Stream.runForEach(([, char]) =>
      Effect.sync(() => {
        const key = String(char);

        received[key] = (received[key] ?? 0) + 1;
      }),
    ),
    Effect.forkChild,
  );

  yield* Effect.all([fakesBehave, Effect.sleep("2 seconds")], { concurrency: "unbounded" });

  const start = now();

  yield* listsWithTimerDue("bare main-thread calls", bareLists);

  const elapsed = now() - start - 400;

  yield* record(`bare list() x${CALLS}: ${elapsed} ms real, ${Math.round(elapsed / CALLS)} ms each`);

  yield* listsWithTimerDue("Raw.call main-thread calls", rawLists);

  yield* record(
    `chars received: idle ${received["a"] ?? 0}/17, during bare main-thread calls ${received["b"] ?? 0}/17, during Raw.call ones ${received["c"] ?? 0}/17`,
  );

  yield* benchmark;

  yield* callUntilGone("chest.pushItems(left, 1, 0) while left detaches", "left", () =>
    invoke("left", "pushItems", "left", 1, 0),
  );

  yield* probe("after detach, peripheral.call(left, size)", () => invoke("left", "size"));

  yield* probe("after detach, peripheral.wrap(left)", () => show(peripheral.wrap("left")));

  yield* callUntilGone("drive.getDiskID() while front detaches", "front", () => invoke("front", "getDiskID"));

  yield* probe("Raw.call(sleep(0.1)) in a generator body", () => {
    sleep(0.1);

    return "slept";
  });

  yield* record(`relay.getInput (no yield) in a generator body: ${invoke("bottom", "getInput", "top")}`);

  yield* record("sleep(0.1) in a generator body: starting");

  const bareSleep = yield* Effect.exit(
    Effect.gen(function* () {
      sleep(0.1);

      yield* Effect.void;
    }),
  );

  yield* record(`sleep(0.1) in a generator body: ${String(bareSleep)}`);
});

CcRuntime.runMain(program);
