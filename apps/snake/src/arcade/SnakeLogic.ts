import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import { nextSeed } from "../domain/random.ts";
import { Scores } from "../domain/Score.ts";
import { initials, insert, qualifies } from "../domain/scores.ts";
import { start, step, turn } from "../domain/snake.ts";
import { stepMillis } from "../domain/speed.ts";
import { boardSize } from "./layout.ts";
import { SnakeMessage } from "./SnakeMessage.ts";
import { SnakeModel, SnakeProps, SnakeScreen } from "./SnakeModel.ts";

/** Saves the leaderboard. Silent: a save that fails leaves the old file, and play goes on. */
export class SaveScores extends Command.Service<SaveScores>()("snake/SaveScores", {
  args: { scores: Scores },
}) {}

const gameOverMillis = 2000;

const idleMillis = 60_000;

const after = (millis: number, message: SnakeMessage) =>
  Stream.fromEffect(Effect.as(Effect.sleep(Duration.millis(millis)), message));

const blankInitials = [0, 0, 0];

/**
 * The Snake arcade with no view: title and leaderboard, the game, and initials for a top score,
 * which it saves. Title -PressedPlay-> Playing -TickedClock (dead)-> Over -ElapsedGameOverDelay->
 * Initials (a leaderboard score) or Title; Initials -SubmittedInitials-> Title with the score added.
 * A message a screen doesn't take leaves the Model as it is.
 */
export const SnakeLogic = Component.define({
  name: "Snake",
  props: SnakeProps,
  model: SnakeModel,
  message: SnakeMessage,
}).logic({
  init: ($) => ({
    screen: SnakeScreen.Title(),
    scores: $.props.scores,
    seed: $.props.seed,
    width: $.props.width,
    height: $.props.height,
  }),
  update: {
    PressedPlay: ($) => {
      const { screen, seed, width, height } = $.model;

      if (screen._tag !== "Title") {
        return $.model;
      }

      const board = boardSize(width, height);

      return $.evolve({
        screen: SnakeScreen.Playing({ game: start(board.width, board.height, seed) }),
        seed: nextSeed,
      });
    },
    PressedDPad: ($, { dir }) => {
      const { screen } = $.model;

      return screen._tag === "Playing"
        ? $.evolve({ screen: SnakeScreen.Playing({ game: turn(screen.game, dir) }) })
        : $.model;
    },
    TickedClock: ($) => {
      const { screen } = $.model;

      if (screen._tag !== "Playing") {
        return $.model;
      }

      const game = step(screen.game);

      return $.evolve({ screen: game.alive ? SnakeScreen.Playing({ game }) : SnakeScreen.Over({ game }) });
    },
    ElapsedGameOverDelay: ($) => {
      const { screen, scores } = $.model;

      if (screen._tag !== "Over") {
        return $.model;
      }

      const { score } = screen.game;

      return $.evolve({
        screen: qualifies(scores, score)
          ? SnakeScreen.Initials({ score, letters: blankInitials })
          : SnakeScreen.Title(),
      });
    },
    PressedLetterArrow: ($, { slot, delta }) => {
      const { screen } = $.model;

      if (screen._tag !== "Initials") {
        return $.model;
      }

      const letters = screen.letters.map((letter, index) =>
        index === slot ? (letter + delta + 26) % 26 : letter,
      );

      return $.evolve({ screen: SnakeScreen.Initials({ score: screen.score, letters }) });
    },
    SubmittedInitials: ($) => {
      const { screen } = $.model;

      if (screen._tag !== "Initials") {
        return $.model;
      }

      const scores = insert($.model.scores, { name: initials(screen.letters), score: screen.score });

      return $.evolve({ screen: SnakeScreen.Title(), scores }).run(SaveScores.make({ scores }));
    },
    ResizedMonitor: ($, { width, height }) => $.evolve({ width, height }),
  },
  subscriptions: ({ model: { screen } }) => [
    screen._tag === "Playing" &&
      Subscription.make("clock", stepMillis(screen.game.score), (millis) =>
        Stream.tick(Duration.millis(millis)).pipe(Stream.drop(1), Stream.as(SnakeMessage.TickedClock())),
      ),
    screen._tag === "Over" &&
      Subscription.make("gameOverDelay", after(gameOverMillis, SnakeMessage.ElapsedGameOverDelay())),
    screen._tag === "Initials" &&
      Subscription.make("initialsIdle", initials(screen.letters), () =>
        after(idleMillis, SnakeMessage.SubmittedInitials()),
      ),
  ],
});
