import { Files, Lua } from "@cc-effect/cc";
import { defaultConfig } from "./settings.ts";
import type { Board, Config } from "./settings.ts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

const path = "/leaderboard/config";

const board: Lua.Decoder<Board> = (value) => {
  const get = Lua.at(value);
  const title = get("title", Lua.string);
  const objective = get("objective", Lua.string);

  return Option.isSome(objective)
    ? Option.map(title, (t): Board => ({ _tag: "Score", title: t, objective: objective.value }))
    : Option.map(
        Option.all({ title, type: get("type", Lua.string), id: get("id", Lua.string) }),
        ({ title: t, type, id }): Board => ({ _tag: "Stat", title: t, stat: { type, id } }),
      );
};

const or = <A>(option: Option.Option<A>, fallback: A) => Option.getOrElse(option, () => fallback);

const decode = (value: Lua.LuaValue): Config => {
  const get = Lua.at(value);

  return {
    boards: or(get("boards", Lua.array(board)), defaultConfig.boards),
    rows: or(get("rows", Lua.number), defaultConfig.rows),
    seconds: or(get("seconds", Lua.number), defaultConfig.seconds),
    monitor: Option.getOrUndefined(get("monitor", Lua.string)),
    textScale: or(get("textScale", Lua.number), defaultConfig.textScale),
    membersOnly: or(get("membersOnly", Lua.boolean), defaultConfig.membersOnly),
    source: Option.getOrUndefined(get("source", Lua.string)),
  };
};

/** The saved settings, or the defaults if there are none (or they can't be read). */
export const loadConfig: Effect.Effect<Config> = Files.readValue(path).pipe(
  Effect.map(Option.match({ onNone: () => defaultConfig, onSome: decode })),
  Effect.orElseSucceed(() => defaultConfig),
);

const encodeBoard = (b: Board) =>
  b._tag === "Stat"
    ? { title: b.title, type: b.stat.type, id: b.stat.id }
    : { title: b.title, objective: b.objective };

/** Writes `config` to `/leaderboard/config`. */
export const saveConfig = (config: Config) =>
  Files.writeValue(path, {
    boards: config.boards.map(encodeBoard),
    rows: config.rows,
    seconds: config.seconds,
    monitor: config.monitor,
    textScale: config.textScale,
    membersOnly: config.membersOnly,
    source: config.source,
  });
