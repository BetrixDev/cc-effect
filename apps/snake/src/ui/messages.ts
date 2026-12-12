import type { Ui } from "@cc-effect/ui";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

/** What the arcade component hears: touches, its screens' timers, and monitor resizes. */
export const Msg = UiSchema.TaggedEnum({
  Play: {},
  Turn: { dir: Schema.Literals(["up", "down", "left", "right"]) },
  Step: {},
  Done: {},
  Pick: { slot: Schema.Finite, delta: Schema.Finite },
  Save: {},
  Resized: { width: Schema.Finite, height: Schema.Finite },
});

/** The view helper for the arcade's messages. */
export type H = Ui.H<typeof Msg.Type>;

/** Width of the side panel that holds the score and the D-pad. */
export const panelWidth = 19;

/** The board, in cells, that fits a `width` by `height` screen beside the panel (cells are 2 wide). */
export const boardSize = (width: number, height: number) => ({
  width: Math.max(6, Math.floor((width - panelWidth - 2) / 2)),
  height: Math.max(5, height - 2),
});
