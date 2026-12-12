import { nextSeed } from "./random.ts";
import { insert, initials, qualifies } from "./scores.ts";
import type { Score } from "./scores.ts";
import { start, step, turn } from "./snake.ts";
import type { Dir, Game } from "./snake.ts";

/** What the monitor shows; each screen holds only what it needs. */
export type Screen =
  | { readonly _tag: "Title" }
  | { readonly _tag: "Playing"; readonly game: Game }
  | { readonly _tag: "Over"; readonly game: Game }
  | { readonly _tag: "Initials"; readonly score: number; readonly letters: ReadonlyArray<number> };

/** The whole arcade: the screen, the leaderboard, and the seed the next game starts from. */
export interface Arcade {
  readonly screen: Screen;
  readonly scores: ReadonlyArray<Score>;
  readonly seed: number;
}

/** What happens to the arcade: touches, and the timers each screen runs. */
export type Event =
  | { readonly _tag: "Play"; readonly width: number; readonly height: number }
  | { readonly _tag: "Turn"; readonly dir: Dir }
  | { readonly _tag: "Step" }
  | { readonly _tag: "Done" }
  | { readonly _tag: "Pick"; readonly slot: number; readonly delta: number }
  | { readonly _tag: "Save" };

const title: Screen = { _tag: "Title" };

const withScreen = (arcade: Arcade, screen: Screen): Arcade => ({ ...arcade, screen });

const fromTitle = (arcade: Arcade, event: Event): Arcade =>
  event._tag === "Play"
    ? {
        ...arcade,
        screen: { _tag: "Playing", game: start(event.width, event.height, arcade.seed) },
        seed: nextSeed(arcade.seed),
      }
    : arcade;

const fromPlaying = (arcade: Arcade, game: Game, event: Event): Arcade => {
  if (event._tag === "Turn") {
    return withScreen(arcade, { _tag: "Playing", game: turn(game, event.dir) });
  }

  if (event._tag !== "Step") {
    return arcade;
  }

  const next = step(game);

  return withScreen(arcade, next.alive ? { _tag: "Playing", game: next } : { _tag: "Over", game: next });
};

const fromOver = (arcade: Arcade, game: Game, event: Event): Arcade => {
  if (event._tag !== "Done") {
    return arcade;
  }

  return withScreen(
    arcade,
    qualifies(arcade.scores, game.score)
      ? { _tag: "Initials", score: game.score, letters: [0, 0, 0] }
      : title,
  );
};

const fromInitials = (
  arcade: Arcade,
  score: number,
  letters: ReadonlyArray<number>,
  event: Event,
): Arcade => {
  if (event._tag === "Pick") {
    const picked = letters.map((letter, slot) =>
      slot === event.slot ? (letter + event.delta + 26) % 26 : letter,
    );

    return withScreen(arcade, { _tag: "Initials", score, letters: picked });
  }

  return event._tag === "Save"
    ? { ...arcade, screen: title, scores: insert(arcade.scores, { name: initials(letters), score }) }
    : arcade;
};

/**
 * The arcade's state machine. Title -Play-> Playing -Step (dead)-> Over -Done-> Initials (a
 * leaderboard score) or Title; Initials -Save-> Title with the score added. An event a screen
 * doesn't take leaves the arcade as it is.
 */
export const transition = (arcade: Arcade, event: Event): Arcade => {
  const { screen } = arcade;

  switch (screen._tag) {
    case "Title":
      return fromTitle(arcade, event);
    case "Playing":
      return fromPlaying(arcade, screen.game, event);
    case "Over":
      return fromOver(arcade, screen.game, event);
    case "Initials":
      return fromInitials(arcade, screen.score, screen.letters, event);
  }
};

/** The arcade before anyone has played: the title screen. */
export const initialArcade = (scores: ReadonlyArray<Score>, seed: number): Arcade => ({
  screen: title,
  scores,
  seed,
});
