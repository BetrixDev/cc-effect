import { CcRuntime, Drive, Events, Peripheral, Redstone, RedstoneRelay, Speaker } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import type { Disk, Term } from "@cc-effect/cc";
import { outcome, record } from "./trace.ts";

const sorted = (set: ReadonlySet<Term.ColourName>) => [...set].toSorted((a, b) => (a < b ? -1 : 1)).join(",");

const diskOf = (disk: Option.Option<Disk>) =>
  Option.match(disk, {
    onNone: () => "none",
    onSome: ({ id, label, mountPath, audioTitle }) =>
      [Option.map(id, (value) => `${value}`), label, mountPath, audioTitle]
        .map((field) => Option.getOrElse(field, () => "-"))
        .join(" "),
  });

const speakerChecks = Effect.gen(function* () {
  const speaker = yield* Peripheral.find(Speaker);

  const notes = yield* Effect.forEach(
    Array.from({ length: 20 }, (_, i) => i),
    (i) => Effect.result(speaker.playNote({ instrument: "harp", pitch: i })),
    { concurrency: "unbounded" },
  );

  const busy = notes.filter((note) => note._tag === "Failure").length;

  yield* record(`notes at once: ${notes.length - busy} played, ${busy > 0 ? "some" : "none"} busy`);

  const retried = Effect.forEach(
    Array.from({ length: 20 }, (_, i) => i),
    (i) =>
      speaker
        .playNote({ instrument: "bell", pitch: i })
        .pipe(
          Effect.retry({
            while: (error) => error._tag === "SpeakerBusy",
            schedule: Schedule.spaced("50 millis"),
          }),
        ),
    { concurrency: "unbounded", discard: true },
  );

  yield* record(`notes with retry: ${yield* outcome(retried, () => "all played")}`);

  let emptied = 0;

  const counting = yield* Events.stream("speaker_audio_empty").pipe(
    Stream.runForEach(() => Effect.sync(() => (emptied += 1))),
    Effect.forkChild,
  );

  yield* Effect.sleep("50 millis");

  const chunks = Stream.fromIterable(Array.from({ length: 3 }, () => Array.from({ length: 4800 }, () => 0)));

  yield* record(`play 3 chunks: ${yield* outcome(speaker.play(chunks), () => "done")}`);

  yield* Fiber.interrupt(counting);

  yield* record(`audio waited for the buffer: ${emptied >= 2}`);

  yield* record(`stop: ${yield* outcome(speaker.stop, () => "done")}`);
});

const relayChecks = Effect.gen(function* () {
  const relay = yield* Peripheral.find(RedstoneRelay);

  const changed = yield* relay.changes.pipe(Stream.take(1), Stream.runDrain, Effect.forkChild);

  yield* Effect.sleep("50 millis");

  yield* relay.setOutput("top", true);

  yield* Fiber.join(changed);

  yield* record("relay changes: seen");

  yield* record(`relay input(top): ${yield* outcome(relay.input("top"), (value) => `${value}`)}`);

  yield* relay.setAnalogOutput("left", 7);

  yield* record(
    `relay analogInput(left): ${yield* outcome(relay.analogInput("left"), (value) => `${value}`)}`,
  );

  yield* record(
    `relay setAnalogOutput(16): ${yield* outcome(relay.setAnalogOutput("left", 16), () => "set")}`,
  );

  yield* relay.setBundledOutput("right", ["red", "white", "red"]);

  yield* record(`relay bundledInput(right): ${yield* outcome(relay.bundledInput("right"), sorted)}`);
});

const localChecks = Effect.gen(function* () {
  yield* Redstone.local.setOutput("back", true);

  yield* record(`local output(back): ${yield* Redstone.local.output("back")}`);

  yield* Redstone.local.setBundledOutput("left", ["lime", "black"]);

  yield* record(`local bundledOutput(left): ${sorted(yield* Redstone.local.bundledOutput("left"))}`);

  yield* record(
    `local setAnalogOutput(-1): ${yield* outcome(Redstone.local.setAnalogOutput("back", -1), () => "set")}`,
  );
});

const driveChecks = Effect.gen(function* () {
  const drive = yield* Peripheral.find(Drive);

  yield* record(`disk: ${yield* outcome(drive.disk, diskOf)}`);

  yield* drive.setLabel(Option.some("renamed"));

  yield* record(`disk after setLabel: ${yield* outcome(drive.disk, diskOf)}`);

  const changed = yield* drive.changes.pipe(Stream.take(1), Stream.runDrain, Effect.forkChild);

  yield* Effect.sleep("50 millis");

  yield* drive.eject;

  yield* Fiber.join(changed);

  yield* record("drive changes: seen");

  yield* record(`disk after eject: ${yield* outcome(drive.disk, diskOf)}`);
});

const program = Effect.gen(function* () {
  print("devices ready");

  yield* speakerChecks;

  yield* relayChecks;

  yield* localChecks;

  yield* driveChecks;
});

CcRuntime.runMain(program);
