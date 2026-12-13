import { CcRuntime, Monitor, Peripheral } from "@cc-effect/cc";
import type { TextScale } from "@cc-effect/cc";
import { UiRuntime } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { Display } from "./arcade/Display.ts";
import { Snake } from "./arcade/Snake.ts";
import { seedFrom } from "./domain/random.ts";
import { loadScores } from "./system/store.ts";

const scales: ReadonlyArray<TextScale> = [2, 1.5, 1, 0.5];

const minWidth = 48;
const minHeight = 17;

const onMonitor = (monitor: Monitor) =>
  Effect.gen(function* () {
    let chosen: TextScale = 0.5;

    for (const scale of scales) {
      yield* monitor.setTextScale(scale);

      const { width, height } = yield* monitor.term.size;

      if (width >= minWidth && height >= minHeight) {
        chosen = scale;

        break;
      }
    }

    yield* monitor.setTextScale(chosen);

    const size = yield* monitor.term.size;

    if (size.width < minWidth || size.height < minHeight) {
      print(`The monitor is small (${size.width}x${size.height}): build it at least 5 wide and 3 tall.`);
    }

    return { name: monitor.name, scale: chosen, size };
  });

const program = Effect.gen(function* () {
  const scores = yield* loadScores;
  const seed = seedFrom(os.epoch("utc"));
  const found = yield* Effect.option(Peripheral.find(Monitor));

  if (Option.isNone(found)) {
    print("No monitor found: playing on this screen. Click to press.");

    const [width, height] = term.getSize();

    return yield* UiRuntime.run(Snake, { scores, seed, width, height }).pipe(Effect.provide(Display.fixed));
  }

  const { name, scale, size } = yield* onMonitor(found.value);

  print(`Snake is running on ${name}. Hold Ctrl+T to stop it.`);

  return yield* UiRuntime.run(
    Snake,
    { scores, seed, width: size.width, height: size.height },
    { monitor: name, textScale: scale },
  ).pipe(Effect.provide(Display.layer(found.value.resizes)));
});

CcRuntime.runMain(program);
