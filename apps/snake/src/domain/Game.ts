import * as Schema from "effect/Schema";

/** A way the snake can head. */
export const Dir = Schema.Literals(["up", "down", "left", "right"]);

export type Dir = typeof Dir.Type;

/** A board cell, counted from 0 at the top left. */
export const Cell = Schema.Struct({ x: Schema.Finite, y: Schema.Finite });

export type Cell = typeof Cell.Type;

/**
 * One game: the snake's `body` (head first), where it heads, up to two turns pressed since the last
 * step, the food, and the seed that places the next food.
 */
export const Game = Schema.Struct({
  width: Schema.Finite,
  height: Schema.Finite,
  body: Schema.Array(Cell),
  dir: Dir,
  queued: Schema.Array(Dir),
  food: Cell,
  score: Schema.Finite,
  steps: Schema.Finite,
  alive: Schema.Boolean,
  seed: Schema.Finite,
});

export type Game = typeof Game.Type;
