import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";
import { Dir } from "../domain/Game.ts";

/** What happened: touches, the timers each screen runs, and the monitor changing size. */
export const SnakeMessage = UiSchema.TaggedEnum({
  PressedPlay: {},
  PressedDPad: { dir: Dir },
  TickedClock: {},
  ElapsedGameOverDelay: {},
  PressedLetterArrow: { slot: Schema.Finite, delta: Schema.Finite },
  SubmittedInitials: {},
  ResizedMonitor: { width: Schema.Finite, height: Schema.Finite },
});

export type SnakeMessage = typeof SnakeMessage.Type;
