import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";
import { Game } from "../domain/Game.ts";
import { Scores } from "../domain/Score.ts";

/** What the monitor shows; each screen holds only what it needs. */
export const SnakeScreen = UiSchema.TaggedEnum({
  Title: {},
  Playing: { game: Game },
  Over: { game: Game },
  Initials: { score: Schema.Finite, letters: Schema.Array(Schema.Finite) },
});

export type SnakeScreen = typeof SnakeScreen.Type;

/** The saved leaderboard, the seed for the first game, and the screen size in characters. */
export const SnakeProps = Schema.Struct({
  scores: Scores,
  seed: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
});

export type SnakeProps = typeof SnakeProps.Type;

/** The screen, the leaderboard, the seed the next game starts from, and the screen size. */
export const SnakeModel = Schema.Struct({
  screen: SnakeScreen,
  scores: Scores,
  seed: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
});

export type SnakeModel = typeof SnakeModel.Type;
