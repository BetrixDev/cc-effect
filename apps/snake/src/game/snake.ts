import { pick } from "./random.ts";

/** A way the snake can head. */
export type Dir = "up" | "down" | "left" | "right";

/** A board cell, counted from 0 at the top left. */
export interface Cell {
  readonly x: number;
  readonly y: number;
}

/**
 * One game: the snake's `body` (head first), where it heads, up to two turns pressed since the last
 * step, the food, and the seed that places the next food.
 */
export interface Game {
  readonly width: number;
  readonly height: number;
  readonly body: ReadonlyArray<Cell>;
  readonly dir: Dir;
  readonly queued: ReadonlyArray<Dir>;
  readonly food: Cell;
  readonly score: number;
  readonly steps: number;
  readonly alive: boolean;
  readonly seed: number;
}

const moves: Readonly<Record<Dir, Cell>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const opposite: Readonly<Record<Dir, Dir>> = { up: "down", down: "up", left: "right", right: "left" };

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

const placeFood = (width: number, height: number, body: ReadonlyArray<Cell>, seed: number) => {
  const taken = new Set(body.map((cell) => cell.y * width + cell.x));
  const free: Array<Cell> = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!taken.has(y * width + x)) {
        free.push({ x, y });
      }
    }
  }

  const [index, next] = pick(seed, free.length);

  return { food: free[index] ?? { x: 0, y: 0 }, seed: next };
};

/**
 * A new game on a `width` by `height` board: a snake of 3 heading right from a third of the way
 * across, with the first food a few cells straight ahead of it.
 */
export const start = (width: number, height: number, seed: number): Game => {
  const y = Math.floor(height / 2);
  const x = Math.max(2, Math.floor(width / 3));

  return {
    width,
    height,
    body: [
      { x, y },
      { x: x - 1, y },
      { x: x - 2, y },
    ],
    dir: "right",
    queued: [],
    food: { x: Math.min(width - 1, x + 3), y },
    score: 0,
    steps: 0,
    alive: true,
    seed,
  };
};

/** Queues a turn for the coming steps; a repeat, a reversal or a third pending turn is ignored. */
export const turn = (game: Game, dir: Dir): Game => {
  const last = game.queued.at(-1) ?? game.dir;

  return game.queued.length >= 2 || dir === last || dir === opposite[last]
    ? game
    : { ...game, queued: [...game.queued, dir] };
};

/** Moves the snake one cell: it grows when it eats, and dies on a wall or its own body. */
export const step = (game: Game): Game => {
  if (!game.alive) {
    return game;
  }

  const dir = game.queued[0] ?? game.dir;
  const queued = game.queued.slice(1);
  const head = game.body[0] ?? game.food;
  const next = { x: head.x + moves[dir].x, y: head.y + moves[dir].y };
  const eats = same(next, game.food);
  const body = eats ? [next, ...game.body] : [next, ...game.body.slice(0, -1)];
  const outside = next.x < 0 || next.y < 0 || next.x >= game.width || next.y >= game.height;

  if (outside || body.slice(1).some((cell) => same(cell, next))) {
    return { ...game, dir, queued, alive: false };
  }

  if (!eats) {
    return { ...game, body, dir, queued, steps: game.steps + 1 };
  }

  if (body.length === game.width * game.height) {
    return { ...game, body, dir, queued, score: game.score + 1, alive: false };
  }

  const { food, seed } = placeFood(game.width, game.height, body, game.seed);

  return { ...game, body, dir, queued, food, seed, score: game.score + 1, steps: game.steps + 1 };
};
