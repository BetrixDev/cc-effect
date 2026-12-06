import { CcRuntime, Monitor, Peripheral } from "@cc-effect/cc";
import type { TextScale } from "@cc-effect/cc";
import { UiRuntime } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { ensureOwnerCode } from "./system/admins.ts";
import { tick } from "./system/automation.ts";
import { serveChat } from "./system/chat.ts";
import { findNetwork } from "./system/network.ts";
import type { Network } from "./system/network.ts";
import { initialState, logTo } from "./system/state.ts";
import { toReport } from "./system/reporting.ts";
import type { State } from "./system/state.ts";
import { loadAll } from "./system/store.ts";
import { updateCommand } from "./system/update.ts";
import { dashboard } from "./ui/Dashboard.ts";
import type { Frame } from "./ui/Dashboard.ts";
import { withField } from "./domain/fields.ts";

const scales: ReadonlyArray<TextScale> = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const textScale = (wanted: number): TextScale => scales.find((scale) => scale >= wanted) ?? 0.5;

type Ref = SubscriptionRef.SubscriptionRef<State>;

const waitForNetwork = (ref: Ref) =>
  Effect.gen(function* () {
    const { config } = yield* SubscriptionRef.get(ref);
    const problem = "No ME Bridge or RS Bridge found: attach one to this computer or its network.";

    return yield* findNetwork(config.bridge).pipe(
      Effect.tapError(() =>
        Effect.andThen(
          SubscriptionRef.update(ref, (current) => withField(current, "problem", problem)),
          ensureOwnerCode(ref),
        ),
      ),
      Effect.retry(Schedule.spaced("5 seconds")),
    );
  });

const automate = (ref: Ref, network: Network) =>
  Effect.gen(function* () {
    yield* ensureOwnerCode(ref);

    yield* tick(ref, network);

    const { config } = yield* SubscriptionRef.get(ref);

    yield* Effect.sleep(`${config.interval} seconds`);
  }).pipe(Effect.forever);

const chat = (ref: Ref, network: Network) =>
  serveChat(ref, network, updateCommand(ref)).pipe(
    Effect.catchTag("PeripheralNotFound", () =>
      Effect.andThen(
        logTo(ref, "No Chat Box attached: commands are off until one is.", "orange"),
        Effect.sleep("10 seconds"),
      ),
    ),
    Effect.forever,
  );

const frames = (
  ref: Ref,
  size: Effect.Effect<{ readonly width: number; readonly height: number }>,
  resizes: Stream.Stream<unknown>,
) => {
  const frame = Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const { width, height } = yield* size;

    return { report: toReport(state, os.epoch("utc")), width, height } satisfies Frame;
  });

  const signals = Stream.mergeAll(
    [Stream.debounce(SubscriptionRef.changes(ref), "500 millis"), Stream.tick("5 seconds"), resizes],
    { concurrency: "unbounded" },
  );

  return { first: frame, all: Stream.mapEffect(signals, () => frame) };
};

const board = (ref: Ref) =>
  Effect.gen(function* () {
    const { config } = yield* SubscriptionRef.get(ref);

    const found = yield* Effect.option(
      config.monitor === undefined ? Peripheral.find(Monitor) : Peripheral.wrap(Monitor, config.monitor),
    );

    if (Option.isNone(found)) {
      yield* SubscriptionRef.update(ref, (current) => ({ ...current, echo: false }));

      const screen = frames(
        ref,
        Effect.sync(() => {
          const [width, height] = term.getSize();

          return { width, height };
        }),
        Stream.empty,
      );

      return yield* UiRuntime.run(dashboard(screen.all, yield* screen.first), {}, {});
    }

    const monitor = found.value;
    const scale = textScale(config.textScale);

    yield* monitor.setTextScale(scale).pipe(Effect.ignore);

    const onMonitor = frames(ref, monitor.term.size, monitor.resizes);

    return yield* UiRuntime.run(
      dashboard(onMonitor.all, yield* onMonitor.first),
      {},
      { monitor: monitor.name, textScale: scale },
    );
  });

const program = Effect.gen(function* () {
  const saved = yield* loadAll;
  const ref = yield* SubscriptionRef.make(initialState(saved));

  print("Storage Brain starting. Ctrl+T stops it.");

  yield* Effect.forkScoped(
    board(ref).pipe(Effect.catch((error) => logTo(ref, `board stopped: ${String(error)}`, "red"))),
  );

  const network = yield* waitForNetwork(ref);

  yield* SubscriptionRef.update(ref, (current) => withField(current, "problem", undefined));

  yield* logTo(ref, `Using the ${network.bridge === "me" ? "ME" : "RS"} Bridge ${network.name}`, "lightBlue");

  yield* Effect.forkScoped(chat(ref, network));

  return yield* automate(ref, network);
}).pipe(Effect.scoped);

CcRuntime.runMain(program);
