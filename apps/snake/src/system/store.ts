import { Files, Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { insert } from "../domain/scores.ts";
import type { Score } from "../domain/Score.ts";

const path = "/snake/scores";

const decode = (value: Lua.LuaValue) => {
  let scores: ReadonlyArray<Score> = [];

  for (const [, item] of Lua.indexed(value)) {
    const entry = Option.all({
      name: Lua.at(item)("name", Lua.string),
      score: Lua.at(item)("score", Lua.number),
    });

    if (Option.isSome(entry)) {
      scores = insert(scores, { name: entry.value.name.slice(0, 3), score: entry.value.score });
    }
  }

  return scores;
};

/** The saved leaderboard; empty when there is none or it doesn't read. */
export const loadScores = Files.readValue(path).pipe(
  Effect.map(Option.match({ onNone: (): ReadonlyArray<Score> => [], onSome: decode })),
  Effect.orElseSucceed((): ReadonlyArray<Score> => []),
);

/** Saves the leaderboard to `/snake/scores`. */
export const saveScores = (scores: ReadonlyArray<Score>) =>
  Files.writeValue(
    path,
    scores.map(({ name, score }) => ({ name, score })),
  );
