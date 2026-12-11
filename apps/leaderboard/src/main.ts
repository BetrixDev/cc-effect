import { CcRuntime, Monitor, Peripheral } from "@cc-effect/cc";
import type { TextScale } from "@cc-effect/cc";
import { ClaimLink, PlayerStats } from "@cc-effect/peripherals";
import type { PeripheralsFailure } from "@cc-effect/peripherals";
import { UiRuntime } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import { board } from "./Board.ts";
import type { Data } from "./Board.ts";
import { runCommand } from "./commands.ts";
import { loadConfig, saveConfig } from "./config.ts";
import type { Board, Config } from "./settings.ts";
import type { Result } from "./screen.ts";

declare const arg: LuaTable<number, string> | undefined;

const scales: ReadonlyArray<TextScale> = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const textScale = (wanted: number): TextScale => scales.find((scale) => scale >= wanted) ?? 0.5;

const args = (): ReadonlyArray<string> => {
  const result: Array<string> = [];

  if (arg !== undefined) {
    for (let i = 1; arg.get(i) !== undefined; i++) {
      result.push(arg.get(i));
    }
  }

  return result;
};

const why = (error: PeripheralsFailure) =>
  error._tag === "UnknownObjective"
    ? `No scoreboard objective '${error.objective}'.`
    : error._tag === "UnknownStatType"
      ? `No stat type '${error.type}'.`
      : error._tag === "PeripheralDetached"
        ? "The Stats Reader was removed."
        : error._tag === "UnknownPlayer"
          ? `Unknown player ${error.player}.`
          : error.message;

const fetchBoard = (stats: PlayerStats, config: Config, item: Board): Effect.Effect<Result> => {
  const page = { limit: config.membersOnly ? 200 : config.rows };

  return (
    item._tag === "Stat" ? stats.leaderboard(item.stat, page) : stats.scoreLeaderboard(item.objective, page)
  ).pipe(
    Effect.map((leaderboard): Result => ({ _tag: "Loaded", leaderboard })),
    Effect.catch((error) => Effect.succeed<Result>({ _tag: "Failed", message: why(error) })),
  );
};

const members = (config: Config) =>
  config.membersOnly
    ? Peripheral.find(ClaimLink).pipe(
        Effect.flatMap((link) => link.members),
        Effect.map((all) => all.map((member) => member.name)),
        Effect.orElseSucceed((): ReadonlyArray<string> => []),
      )
    : Effect.undefined;

const load = (stats: PlayerStats): Effect.Effect<Data> =>
  Effect.gen(function* () {
    const config = yield* loadConfig;
    const results = yield* Effect.forEach(config.boards, (item) => fetchBoard(stats, config, item));

    return { config, results, members: yield* members(config) };
  });

const findStats = Peripheral.find(PlayerStats).pipe(
  Effect.tapError(() =>
    Effect.sync(() => print("No Stats Reader attached: place one next to this computer.")),
  ),
  Effect.retry(Schedule.spaced("5 seconds")),
);

const show = Effect.gen(function* () {
  const stats = yield* findStats;
  const first = yield* load(stats);

  const data = Stream.merge(stats.updates, Stream.tick("60 seconds")).pipe(
    Stream.mapEffect(() => load(stats)),
  );

  const component = board(data, first, os.epoch("utc"));

  const found = yield* Effect.option(
    first.config.monitor === undefined
      ? Peripheral.find(Monitor)
      : Peripheral.wrap(Monitor, first.config.monitor),
  );

  print("Leaderboard running. Ctrl+T stops it.");

  if (Option.isNone(found)) {
    return yield* UiRuntime.run(component, {}, {});
  }

  const scale = textScale(first.config.textScale);

  yield* found.value.setTextScale(scale).pipe(Effect.ignore);

  return yield* UiRuntime.run(component, {}, { monitor: found.value.name, textScale: scale });
});

const command = (words: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const outcome = runCommand(yield* loadConfig, words);

    if (outcome.config !== undefined) {
      yield* saveConfig(outcome.config).pipe(Effect.ignore);
    }

    for (const line of outcome.lines) {
      print(line);
    }
  });

const words = args();

CcRuntime.runMain(words.length === 0 ? show : command(words));
