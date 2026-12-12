import { Ui } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import type { Score } from "../game/scores.ts";
import { initialArcade, transition } from "../game/screen.ts";
import type { Arcade, Event } from "../game/screen.ts";
import { stepMillis } from "../game/speed.ts";
import { saveScores } from "../system/store.ts";
import { playView } from "./board.ts";
import { boardSize, Msg } from "./messages.ts";
import { initialsView, titleView } from "./screens.ts";

type Message = typeof Msg.Type;

const isObject = (value: unknown) => typeof value === "object" && value !== null;

const Scores = Schema.declare((value: unknown): value is ReadonlyArray<Score> => isObject(value));
const ArcadeSchema = Schema.declare((value: unknown): value is Arcade => isObject(value));

const SaveScores = Command.make("SaveScores", { args: { scores: Scores } }, ({ scores }) =>
  saveScores(scores).pipe(Effect.ignore, Effect.as(Component.noop)),
);

const after = (millis: number, message: Message) =>
  Stream.fromEffect(Effect.as(Effect.sleep(`${millis} millis`), message));

const idleMillis = 60_000;

const toEvent = (
  message: Exclude<Message, { readonly _tag: "Resized" }>,
  width: number,
  height: number,
): Event => {
  switch (message._tag) {
    case "Play":
      return { _tag: "Play", ...boardSize(width, height) };
    case "Turn":
      return { _tag: "Turn", dir: message.dir };
    case "Pick":
      return { _tag: "Pick", slot: message.slot, delta: message.delta };
    case "Step":
    case "Done":
    case "Save":
      return { _tag: message._tag };
  }
};

const timers = (arcade: Arcade): ReadonlyArray<Subscription.Subscription<Message>> => {
  const { screen } = arcade;

  switch (screen._tag) {
    case "Title":
      return [];
    case "Playing": {
      const millis = stepMillis(screen.game.score);

      return [Subscription.make("step", [screen.game.steps, millis], () => after(millis, Msg.Step()))];
    }
    case "Over":
      return [Subscription.make("over", after(2000, Msg.Done()))];
    case "Initials":
      return [Subscription.make("idle", screen.letters.join(""), () => after(idleMillis, Msg.Save()))];
  }
};

/**
 * The Snake arcade on a screen of `width` by `height`: title and leaderboard, the game, and initials
 * for a top score, which it saves. `resizes` tells it when the monitor changes size.
 */
export const arcade = (resizes: Stream.Stream<{ readonly width: number; readonly height: number }>) =>
  Ui.component({
    name: "Snake",
    props: Schema.Struct({
      scores: Scores,
      seed: Schema.Finite,
      width: Schema.Finite,
      height: Schema.Finite,
    }),
    model: Schema.Struct({ arcade: ArcadeSchema, width: Schema.Finite, height: Schema.Finite }),
    message: Msg,
  }).make({
    init: ($) => ({
      arcade: initialArcade($.props.scores, $.props.seed),
      width: $.props.width,
      height: $.props.height,
    }),
    update: ($, message) => {
      if (message._tag === "Resized") {
        return $.evolve({ width: () => message.width, height: () => message.height });
      }

      const next = transition($.model.arcade, toEvent(message, $.model.width, $.model.height));
      const evolved = $.evolve({ arcade: () => next });

      return next.scores === $.model.arcade.scores
        ? evolved
        : evolved.run(SaveScores.make({ scores: next.scores }));
    },
    subscriptions: ({ model }) => [
      Subscription.make(
        "resize",
        Stream.map(resizes, (size) => Msg.Resized(size)),
      ),
      ...timers(model.arcade),
    ],
    view: (h, { arcade: { screen, scores } }) => {
      switch (screen._tag) {
        case "Title":
          return titleView(h, scores);
        case "Playing":
        case "Over":
          return playView(h, screen.game, scores);
        case "Initials":
          return initialsView(h, screen.score, screen.letters);
      }
    },
  });
