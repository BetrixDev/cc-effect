import type { Term } from "@cc-effect/cc";
import type { Score } from "../game/scores.ts";
import type { Dir, Game } from "../game/snake.ts";
import { Msg } from "./messages.ts";
import type { H } from "./messages.ts";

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

const board = (h: H, game: Game) => {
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

const pad = (h: H, dir: Dir) =>
  h.box
    .style({ width: 5, height: 3, bg: "lightGrey", fg: "black", align: "center", justify: "center" })
    .children(h.text(glyphs[dir]))
    .on("press", Msg.Turn({ dir }));

const gap = (h: H) => h.box.style({ width: 5, height: 3 });

const dpad = (h: H) =>
  h.box.children(
    h.box.style({ direction: "row", gap: 1 }).children(gap(h), pad(h, "up"), gap(h)),
    h.box.style({ direction: "row", gap: 1 }).children(pad(h, "left"), gap(h), pad(h, "right")),
    h.box.style({ direction: "row", gap: 1 }).children(gap(h), pad(h, "down"), gap(h)),
  );

/** A game in play (or just lost): the board, and a panel with the score, best score and D-pad. */
export const playView = (h: H, game: Game, scores: ReadonlyArray<Score>) => {
  const best = Math.max(game.score, scores[0]?.score ?? 0);

  return h.box
    .style({ direction: "row" })
    .children(
      board(h, game),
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
          dpad(h),
        ),
    );
};
