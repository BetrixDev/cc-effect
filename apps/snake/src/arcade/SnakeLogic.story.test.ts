import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import { Story } from "effect/ui/testing";
import type { Scores } from "../domain/Score.ts";
import { start } from "../domain/snake.ts";
import type { Game } from "../domain/Game.ts";
import { SaveScores, SnakeLogic } from "./SnakeLogic.ts";
import { SnakeMessage } from "./SnakeMessage.ts";
import { SnakeScreen } from "./SnakeModel.ts";
import type { SnakeModel } from "./SnakeModel.ts";

const props = { scores: [], seed: 42, width: 51, height: 19 };

const game = start(15, 17, 1);

const dead: Game = { ...game, score: 1, alive: false };

const model = (screen: SnakeScreen, scores: Scores = []): SnakeModel => ({
  screen,
  scores,
  seed: 42,
  width: 51,
  height: 19,
});

const full: Scores = [50, 40, 30, 20, 10].map((score) => ({ name: "AAA", score }));

describe("SnakeLogic", () => {
  it.effect("starts on the title and plays a board that fits beside the panel", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      assert.strictEqual(story.model.screen._tag, "Title");

      assert.deepStrictEqual(story.subscriptions, []);

      story.send(SnakeMessage.PressedPlay());

      const { screen } = story.model;

      assert.strictEqual(screen._tag, "Playing");

      assert.deepStrictEqual(screen._tag === "Playing" && [screen.game.width, screen.game.height], [15, 17]);

      assert.notStrictEqual(story.model.seed, props.seed);
    }),
  );

  it.effect("ignores the D-pad and the clock on the title", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story.send(SnakeMessage.PressedDPad({ dir: "up" })).send(SnakeMessage.TickedClock());

      assert.deepStrictEqual(story.model, model(SnakeScreen.Title()));
    }),
  );

  it.effect("runs the clock while playing, faster as the score grows", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story.given(model(SnakeScreen.Playing({ game })));

      assert.deepStrictEqual(story.subscriptions, ["clock:350"]);

      story.given(model(SnakeScreen.Playing({ game: { ...game, score: 5 } })));

      assert.deepStrictEqual(story.subscriptions, ["clock:300"]);
    }),
  );

  it.effect("turns with the D-pad and moves on each tick", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story
        .given(model(SnakeScreen.Playing({ game })))
        .send(SnakeMessage.PressedDPad({ dir: "up" }))
        .subscription("clock:350", SnakeMessage.TickedClock());

      const { screen } = story.model;

      assert.deepStrictEqual(screen._tag === "Playing" && screen.game.body[0], { x: 5, y: 7 });
    }),
  );

  it.effect("goes over on a wall, then back to the title for a score that doesn't place", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      const atWall: Game = { ...game, body: [{ x: 14, y: 8 }], dir: "right", food: { x: 0, y: 0 } };

      story
        .given(model(SnakeScreen.Playing({ game: atWall }), full))
        .subscription("clock:350", SnakeMessage.TickedClock());

      assert.strictEqual(story.model.screen._tag, "Over");

      assert.deepStrictEqual(story.subscriptions, ["gameOverDelay"]);

      story.subscription("gameOverDelay", SnakeMessage.ElapsedGameOverDelay());

      assert.strictEqual(story.model.screen._tag, "Title");
    }),
  );

  it.effect("asks for initials for a top score, then saves the leaderboard", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story
        .given(model(SnakeScreen.Over({ game: dead })))
        .subscription("gameOverDelay", SnakeMessage.ElapsedGameOverDelay());

      assert.deepStrictEqual(story.model.screen, SnakeScreen.Initials({ score: 1, letters: [0, 0, 0] }));

      assert.deepStrictEqual(story.subscriptions, ['initialsIdle:"AAA"']);

      story
        .send(SnakeMessage.PressedLetterArrow({ slot: 0, delta: 1 }))
        .send(SnakeMessage.PressedLetterArrow({ slot: 2, delta: -1 }))
        .send(SnakeMessage.SubmittedInitials())
        .expectExact(SaveScores.make({ scores: [{ name: "BAZ", score: 1 }] }))
        .resolve(SaveScores, Component.noop);

      assert.strictEqual(story.model.screen._tag, "Title");

      assert.deepStrictEqual(story.model.scores, [{ name: "BAZ", score: 1 }]);
    }),
  );

  it.effect("saves what is picked when the initials screen sits idle", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story
        .given(model(SnakeScreen.Initials({ score: 7, letters: [2, 0, 0] })))
        .subscription('initialsIdle:"CAA"', SnakeMessage.SubmittedInitials())
        .expectExact(SaveScores.make({ scores: [{ name: "CAA", score: 7 }] }))
        .resolve(SaveScores, Component.noop);

      assert.strictEqual(story.model.screen._tag, "Title");
    }),
  );

  it.effect("keeps the new size for the next board", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(SnakeLogic, props);

      story.send(SnakeMessage.ResizedMonitor({ width: 79, height: 24 })).send(SnakeMessage.PressedPlay());

      const { screen } = story.model;

      assert.deepStrictEqual(screen._tag === "Playing" && [screen.game.width, screen.game.height], [29, 22]);
    }),
  );
});
