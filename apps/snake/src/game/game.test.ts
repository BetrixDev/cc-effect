import { describe, expect, it } from "@effect/vitest";
import { nextSeed, pick, seedFrom } from "./random.ts";
import { initials, insert, qualifies } from "./scores.ts";
import type { Score } from "./scores.ts";
import { initialArcade, transition } from "./screen.ts";
import type { Arcade, Event } from "./screen.ts";
import { start, step, turn } from "./snake.ts";
import { stepMillis } from "./speed.ts";
import type { Game } from "./snake.ts";

const steps = (game: Game, count: number) => {
  let current = game;

  for (let i = 0; i < count; i++) {
    current = step(current);
  }

  return current;
};

const run = (arcade: Arcade, events: ReadonlyArray<Event>) => events.reduce(transition, arcade);

const play: Event = { _tag: "Play", width: 15, height: 17 };

describe("the snake", () => {
  it("starts heading right with food straight ahead", () => {
    const game = start(15, 17, 1);

    expect(game.body).toStrictEqual([
      { x: 5, y: 8 },
      { x: 4, y: 8 },
      { x: 3, y: 8 },
    ]);

    expect(game.food).toStrictEqual({ x: 8, y: 8 });
  });

  it("eats, grows and places new food off its body", () => {
    const game = steps(start(15, 17, 1), 3);

    expect(game.score).toBe(1);
    expect(game.body).toHaveLength(4);
    expect(game.body.some((cell) => cell.x === game.food.x && cell.y === game.food.y)).toBe(false);
  });

  it("ignores reversals, repeats and a third queued turn", () => {
    const game = start(15, 17, 1);

    expect(turn(game, "left")).toBe(game);
    expect(turn(game, "right")).toBe(game);
    expect(turn(turn(turn(game, "up"), "left"), "down").queued).toStrictEqual(["up", "left"]);
  });

  it("takes queued turns one step at a time", () => {
    const game = step(turn(turn(start(15, 17, 1), "up"), "left"));

    expect(game.dir).toBe("up");
    expect(game.body[0]).toStrictEqual({ x: 5, y: 7 });
    expect(step(game).body[0]).toStrictEqual({ x: 4, y: 7 });
  });

  it("dies on a wall", () => {
    const game = steps(start(15, 17, 1), 10);

    expect(game.alive).toBe(false);
    expect(game.score).toBe(1);
    expect(step(game)).toBe(game);
  });

  it("dies on its own body", () => {
    const fed = steps(start(15, 17, 1), 3);
    const long: Game = { ...fed, body: [...fed.body, { x: 2, y: 8 }, { x: 1, y: 8 }] };
    const dirs = ["down", "left", "up"] as const;
    const game = dirs.reduce((current, dir) => step(turn(current, dir)), long);

    expect(game.alive).toBe(false);
  });

  it("speeds up to a floor", () => {
    expect(stepMillis(0)).toBe(350);
    expect(stepMillis(5)).toBe(300);
    expect(stepMillis(100)).toBe(200);
  });
});

describe("random", () => {
  it("stays in range and is repeatable", () => {
    const seed = seedFrom(1_765_000_000_000);

    expect(seed).toBeGreaterThan(0);
    expect(nextSeed(seed)).toBe(nextSeed(seed));

    let current = seed;

    for (let i = 0; i < 100; i++) {
      const [value, next] = pick(current, 7);

      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);

      current = next;
    }
  });
});

describe("scores", () => {
  const full: ReadonlyArray<Score> = [50, 40, 30, 20, 10].map((score) => ({ name: "AAA", score }));

  it("qualifies above zero with room, or beating the lowest", () => {
    expect(qualifies([], 0)).toBe(false);
    expect(qualifies([], 1)).toBe(true);
    expect(qualifies(full, 10)).toBe(false);
    expect(qualifies(full, 11)).toBe(true);
  });

  it("inserts below equal scores and keeps five", () => {
    const next = insert(full, { name: "NEW", score: 30 });

    expect(next.map((entry) => entry.score)).toStrictEqual([50, 40, 30, 30, 20]);
    expect(next[3]?.name).toBe("NEW");
  });

  it("spells initials", () => {
    expect(initials([0, 1, 25])).toBe("ABZ");
  });
});

describe("the arcade", () => {
  const fresh = initialArcade([], 42);

  it("only plays from the title", () => {
    expect(transition(fresh, { _tag: "Step" })).toBe(fresh);
    expect(transition(fresh, { _tag: "Turn", dir: "up" })).toBe(fresh);
    expect(run(fresh, [play]).screen._tag).toBe("Playing");
    expect(run(fresh, [play]).seed).not.toBe(fresh.seed);
  });

  it("goes over, then to initials for a top score, then saves it", () => {
    const steps10 = Array.from({ length: 10 }, (): Event => ({ _tag: "Step" }));
    const over = run(fresh, [play, ...steps10]);

    expect(over.screen._tag).toBe("Over");
    expect(transition(over, { _tag: "Turn", dir: "up" })).toBe(over);

    const naming = run(over, [{ _tag: "Done" }]);

    expect(naming.screen).toStrictEqual({ _tag: "Initials", score: 1, letters: [0, 0, 0] });

    const saved = run(naming, [
      { _tag: "Pick", slot: 0, delta: 1 },
      { _tag: "Pick", slot: 2, delta: -1 },
      { _tag: "Save" },
    ]);

    expect(saved.screen._tag).toBe("Title");
    expect(saved.scores).toStrictEqual([{ name: "BAZ", score: 1 }]);
  });

  it("goes back to the title for a score that doesn't place", () => {
    const events: ReadonlyArray<Event> = [
      play,
      { _tag: "Turn", dir: "up" },
      ...Array.from({ length: 9 }, (): Event => ({ _tag: "Step" })),
      { _tag: "Done" },
    ];

    const after = run(fresh, events);

    expect(after.screen._tag).toBe("Title");
    expect(after.scores).toBe(fresh.scores);
  });
});
