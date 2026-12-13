import type { Term } from "@cc-effect/cc";
import type { Ui } from "@cc-effect/ui";
import type { Score } from "../domain/Score.ts";
import type { Dir, Game } from "../domain/Game.ts";
import { SnakeMessage } from "./SnakeMessage.ts";

type H = Ui.H<SnakeMessage>;

type Colour = Term.ColourName;

interface Run {
  readonly colour: Colour;
  readonly length: number;
}

const rowRuns = (game: Game, y: number, cells: ReadonlyMap<number, Colour>) => {
  const runs: Array<Run> = [];

  for (let x = 0; x < game.width; x++) {
    const colour =
      cells.get(y * game.width + x) ?? (game.food.x === x && game.food.y === y ? "red" : "black");

    const last = runs.at(-1);

    if (last !== undefined && last.colour === colour) {
      runs[runs.length - 1] = { colour, length: last.length + 1 };
    } else {
      runs.push({ colour, length: 1 });
    }
  }

  return runs;
};

const snakeCells = (game: Game) => {
  const cells = new Map<number, Colour>();

  game.body.forEach((cell, index) => {
    cells.set(cell.y * game.width + cell.x, index === 0 ? (game.alive ? "green" : "orange") : "lime");
  });

  return cells;
};

const Board = (h: H, game: Game) => {
  const cells = snakeCells(game);
  const rows = [];

  for (let y = 0; y < game.height; y++) {
    rows.push(
      h.box
        .style({ direction: "row", height: 1 })
        .children(
          ...rowRuns(game, y, cells).map(({ colour, length }) =>
            h.text.style({ width: length * 2, bg: colour }).children(" ".repeat(length * 2)),
          ),
        ),
    );
  }

  return h.box.style({ bg: "grey", padding: [1, 1] }).children(...rows);
};

const glyphs: Readonly<Record<Dir, string>> = {
  up: "\u001e",
  down: "\u001f",
  left: "\u0011",
  right: "\u0010",
};

const Pad = (h: H, dir: Dir) =>
  h.box
    .style({ width: 5, height: 3, bg: "lightGrey", fg: "black", align: "center", justify: "center" })
    .children(h.text(glyphs[dir]))
    .on("press", SnakeMessage.PressedDPad({ dir }));

const Gap = (h: H) => h.box.style({ width: 5, height: 3 });

const DPad = (h: H) =>
  h.box.children(
    h.box.style({ direction: "row", gap: 1 }).children(Gap(h), Pad(h, "up"), Gap(h)),
    h.box.style({ direction: "row", gap: 1 }).children(Pad(h, "left"), Gap(h), Pad(h, "right")),
    h.box.style({ direction: "row", gap: 1 }).children(Gap(h), Pad(h, "down"), Gap(h)),
  );

/** A game in play (or just lost): the board, and a panel with the score, best score and D-pad. */
export const PlayScreen = (h: H, game: Game, scores: ReadonlyArray<Score>) => {
  const best = Math.max(game.score, scores[0]?.score ?? 0);

  return h.box
    .style({ direction: "row" })
    .children(
      Board(h, game),
      h.box
        .style({ padding: [1, 1], gap: 1, width: "fill" })
        .children(
          h.box.children(
            h.text.style({ fg: "yellow" }).children(`SCORE ${game.score}`),
            h.text.style({ fg: "lightGrey" }).children(`BEST  ${best}`),
          ),
          game.alive
            ? h.text.style({ height: 1 }).children("")
            : h.text.style({ fg: "white", bg: "red", textAlign: "center" }).children("GAME OVER"),
          DPad(h),
        ),
    );
};
