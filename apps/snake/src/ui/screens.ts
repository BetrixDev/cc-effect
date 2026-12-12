import type { Score } from "../game/scores.ts";
import { initials } from "../game/scores.ts";
import { Msg } from "./messages.ts";
import type { H } from "./messages.ts";

const scoreLine = (h: H, { name, score }: Score, index: number) =>
  h.text
    .style({ fg: index === 0 ? "yellow" : "white" })
    .children(`${index + 1}. ${name} ${String(score).padStart(5)}`);

/** The title screen: the name, a big PLAY button and the top scores. */
export const titleView = (h: H, scores: ReadonlyArray<Score>) =>
  h.box
    .style({ align: "center", gap: 1, padding: [1, 0] })
    .children(
      h.text.style({ fg: "lime" }).children("S N A K E"),
      h.box
        .style({ width: 16, height: 5, bg: "green", fg: "white", align: "center", justify: "center" })
        .children(h.text("PLAY"))
        .on("press", Msg.Play()),
      h.box
        .style({ align: "center" })
        .children(
          h.text.style({ fg: "orange" }).children("TOP SCORES"),
          ...(scores.length === 0
            ? [h.text.style({ fg: "lightGrey" }).children("No scores yet")]
            : scores.map((score, index) => scoreLine(h, score, index))),
        ),
    );

const arrow = (h: H, glyph: string, slot: number, delta: number) =>
  h.box
    .style({ width: 5, height: 3, bg: "lightGrey", fg: "black", align: "center", justify: "center" })
    .children(h.text(glyph))
    .on("press", Msg.Pick({ slot, delta }));

const slot = (h: H, letter: string, index: number) =>
  h.box
    .style({ align: "center" })
    .children(
      arrow(h, "\u001e", index, 1),
      h.text.style({ fg: "yellow", width: 5, textAlign: "center" }).children(letter),
      arrow(h, "\u001f", index, -1),
    );

/** Entering initials for a leaderboard score: a letter picker per slot and an OK button. */
export const initialsView = (h: H, score: number, letters: ReadonlyArray<number>) =>
  h.box.style({ align: "center", gap: 1, padding: [1, 0] }).children(
    h.text.style({ fg: "yellow" }).children("NEW HIGH SCORE!"),
    h.text(`Score ${score}`),
    h.box.style({ direction: "row", gap: 2 }).children(
      ...initials(letters)
        .split("")
        .map((letter, index) => slot(h, letter, index)),
    ),
    h.box
      .style({ width: 10, height: 3, bg: "green", fg: "white", align: "center", justify: "center" })
      .children(h.text("OK"))
      .on("press", Msg.Save()),
  );
