import { defaultConfig } from "./settings.ts";
import type { Board, Config } from "./settings.ts";

/** What a command does: the settings to save (if they changed), and lines to print. */
export interface Outcome {
  readonly config: Config | undefined;
  readonly lines: ReadonlyArray<string>;
}

const named = (id: string) => (id.includes(":") ? id : `minecraft:${id}`);

const words = (id: string) => {
  const [, path = id] = id.split(":");
  const spaced = path.replaceAll("_one_cm", "").replaceAll("_", " ");

  return `${spaced.slice(0, 1).toUpperCase()}${spaced.slice(1)}`;
};

const verbs = new Map([
  ["minecraft:mined", "mined"],
  ["minecraft:crafted", "crafted"],
  ["minecraft:used", "used"],
  ["minecraft:broken", "broken"],
  ["minecraft:picked_up", "picked up"],
  ["minecraft:dropped", "dropped"],
  ["minecraft:killed", "killed"],
  ["minecraft:killed_by", "deaths by"],
]);

/** A title for a stat with none given: `Diamond ore mined`, `Play time`. */
export const titleOf = (type: string, id: string) => {
  const verb = verbs.get(type);

  return verb === undefined
    ? words(id)
    : type === "minecraft:killed_by"
      ? `Deaths by ${words(id).toLowerCase()}`
      : `${words(id)} ${verb}`;
};

const help = [
  "leaderboard                     run the board",
  "leaderboard list                show the boards",
  "leaderboard add stat <type> <id> [title]",
  "leaderboard add score <objective> [title]",
  "leaderboard remove <n>          drop board n",
  "leaderboard set rows|seconds|scale <number>",
  "leaderboard set monitor <name|auto>",
  "leaderboard set members on|off  team only (Claim Link)",
  "leaderboard reset               back to the defaults",
];

const describe = (board: Board, index: number) =>
  `${index + 1}. ${board.title} (${board._tag === "Stat" ? `${board.stat.type} ${board.stat.id}` : `score ${board.objective}`})`;

const say = (...lines: ReadonlyArray<string>): Outcome => ({ config: undefined, lines });

const saved = (config: Config, line: string): Outcome => ({ config, lines: [line] });

const numbers = { rows: [1, 50], seconds: [3, 600], scale: [0.5, 5] } as const;

const set = (config: Config, key: string | undefined, value: string | undefined): Outcome => {
  if (key === "monitor" && value !== undefined) {
    return saved({ ...config, monitor: value === "auto" ? undefined : value }, `monitor: ${value}`);
  }

  if (key === "members" && (value === "on" || value === "off")) {
    return saved({ ...config, membersOnly: value === "on" }, `team only: ${value}`);
  }

  if (key === "rows" || key === "seconds" || key === "scale") {
    const n = Number(value);
    const [low, high] = numbers[key];

    if (Number.isNaN(n) || n < low || n > high) {
      return say(`${key} is a number from ${low} to ${high}.`);
    }

    return saved(
      key === "rows"
        ? { ...config, rows: Math.floor(n) }
        : key === "seconds"
          ? { ...config, seconds: n }
          : { ...config, textScale: n },
      `${key}: ${n}`,
    );
  }

  return say("Usage: leaderboard set rows|seconds|scale <number>, monitor <name|auto>, members on|off");
};

const add = (config: Config, args: ReadonlyArray<string>): Outcome => {
  const [kind, first, second, ...rest] = args;

  if (kind === "stat" && first !== undefined && second !== undefined) {
    const type = named(first);
    const id = named(second);

    const board: Board = {
      _tag: "Stat",
      title: rest.length > 0 ? rest.join(" ") : titleOf(type, id),
      stat: { type, id },
    };

    return saved(
      { ...config, boards: [...config.boards, board] },
      `Added ${describe(board, config.boards.length)}`,
    );
  }

  if (kind === "score" && first !== undefined) {
    const title = [second, ...rest].filter((word) => word !== undefined).join(" ");
    const board: Board = { _tag: "Score", title: title === "" ? first : title, objective: first };

    return saved(
      { ...config, boards: [...config.boards, board] },
      `Added ${describe(board, config.boards.length)}`,
    );
  }

  return say("Usage: leaderboard add stat <type> <id> [title], or add score <objective> [title]");
};

const remove = (config: Config, which: string | undefined): Outcome => {
  const index = Number(which) - 1;
  const board = config.boards[index];

  if (board === undefined || !Number.isInteger(index)) {
    return say(`There is no board ${which ?? ""}: see leaderboard list.`);
  }

  if (config.boards.length === 1) {
    return say("That's the last board: add another first.");
  }

  return saved({ ...config, boards: config.boards.filter((_, i) => i !== index) }, `Removed ${board.title}`);
};

/** Runs `leaderboard <args>` against `config`. */
export const runCommand = (config: Config, args: ReadonlyArray<string>): Outcome => {
  const [head, ...rest] = args;

  switch (head) {
    case "list":
      return say(
        ...config.boards.map(describe),
        `rows ${config.rows}, ${config.seconds}s each, scale ${config.textScale}, monitor ${config.monitor ?? "auto"}, team only ${config.membersOnly ? "on" : "off"}`,
      );
    case "add":
      return add(config, rest);
    case "remove":
      return remove(config, rest[0]);
    case "set":
      return set(config, rest[0], rest[1]);
    case "reset":
      return saved({ ...defaultConfig, source: config.source }, "Back to the default boards and settings.");
    default:
      return say(...help);
  }
};
