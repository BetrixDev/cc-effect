import type { Ui } from "@cc-effect/ui";
import type { Score } from "../domain/Score.ts";
import { initials } from "../domain/scores.ts";
import { SnakeMessage } from "./SnakeMessage.ts";

type H = Ui.H<SnakeMessage>;

const ScoreLine = (h: H, { name, score }: Score, index: number) =>
  h.text
    .style({ fg: index === 0 ? "yellow" : "white" })
    .children(`${index + 1}. ${name} ${String(score).padStart(5)}`);

/** The title screen: the name, a big PLAY button and the top scores. */
export const TitleScreen = (h: H, scores: ReadonlyArray<Score>) =>
  h.box
    .style({ align: "center", gap: 1, padding: [1, 0] })
    .children(
      h.text.style({ fg: "lime" }).children("S N A K E"),
      h.box
        .style({ width: 16, height: 5, bg: "green", fg: "white", align: "center", justify: "center" })
        .children(h.text("PLAY"))
        .on("press", SnakeMessage.PressedPlay()),
      h.box
        .style({ align: "center" })
        .children(
          h.text.style({ fg: "orange" }).children("TOP SCORES"),
          ...(scores.length === 0
            ? [h.text.style({ fg: "lightGrey" }).children("No scores yet")]
            : scores.map((score, index) => ScoreLine(h, score, index))),
        ),
    );

const LetterArrow = (h: H, glyph: string, slot: number, delta: number) =>
  h.box
    .style({ width: 5, height: 3, bg: "lightGrey", fg: "black", align: "center", justify: "center" })
    .children(h.text(glyph))
    .on("press", SnakeMessage.PressedLetterArrow({ slot, delta }));

const LetterSlot = (h: H, letter: string, index: number) =>
  h.box
    .style({ align: "center" })
    .children(
      LetterArrow(h, "\u001e", index, 1),
      h.text.style({ fg: "yellow", width: 5, textAlign: "center" }).children(letter),
      LetterArrow(h, "\u001f", index, -1),
    );

/** Entering initials for a leaderboard score: a letter picker per slot and an OK button. */
export const InitialsScreen = (h: H, score: number, letters: ReadonlyArray<number>) =>
  h.box.style({ align: "center", gap: 1, padding: [1, 0] }).children(
    h.text.style({ fg: "yellow" }).children("NEW HIGH SCORE!"),
    h.text(`Score ${score}`),
    h.box.style({ direction: "row", gap: 2 }).children(
      ...initials(letters)
        .split("")
        .map((letter, index) => LetterSlot(h, letter, index)),
    ),
    h.box
      .style({ width: 10, height: 3, bg: "green", fg: "white", align: "center", justify: "center" })
      .children(h.text("OK"))
      .on("press", SnakeMessage.SubmittedInitials()),
  );
