import { Ui } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Subscription from "effect/ui/Subscription";
import { saveScores } from "../system/store.ts";
import { Display } from "./Display.ts";
import { PlayScreen } from "./PlayScreen.ts";
import { InitialsScreen, TitleScreen } from "./Screens.ts";
import { SaveScores, SnakeLogic } from "./SnakeLogic.ts";
import { SnakeMessage } from "./SnakeMessage.ts";

const monitorResizes = Stream.unwrap(
  Effect.gen(function* () {
    const { resizes } = yield* Display;

    return Stream.map(resizes, SnakeMessage.ResizedMonitor);
  }),
);

/**
 * `SnakeLogic` drawn on a CC screen: the title and leaderboard, the board beside a D-pad, and the
 * initials picker. It hears the `Display`'s resizes, and needs `SaveScores`: use `Snake`.
 */
export const SnakeNoDeps = Ui.component(SnakeLogic).make({
  subscriptions: () => [Subscription.make("monitorResize", monitorResizes)],
  view: (h, { screen, scores }) => {
    switch (screen._tag) {
      case "Title":
        return TitleScreen(h, scores);
      case "Playing":
      case "Over":
        return PlayScreen(h, screen.game, scores);
      case "Initials":
        return InitialsScreen(h, screen.score, screen.letters);
    }
  },
});

const SaveScoresToDisk = SaveScores.toLayer(({ scores }) => Effect.ignore(saveScores(scores)));

/** The Snake arcade, saving scores to disk. Mounting it needs only a `Display`. */
export const Snake = SnakeNoDeps.pipe(Component.provide(SaveScoresToDisk));
