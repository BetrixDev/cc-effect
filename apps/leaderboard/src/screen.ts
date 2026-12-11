import { formatCount, formatValue } from "@cc-effect/peripherals/format";
import type { Leaderboard } from "@cc-effect/peripherals";
import type { Board } from "./settings.ts";

/** A board's data: the leaderboard, or why it couldn't be read. */
export type Result =
  | { readonly _tag: "Loaded"; readonly leaderboard: Leaderboard }
  | { readonly _tag: "Failed"; readonly message: string };

/** The colours a row can be drawn in: gold, silver and bronze for the top three. */
export type Tone = "yellow" | "lightGrey" | "orange" | "white";

/** One line of a board, ready to draw. */
export interface Row {
  readonly rank: string;
  readonly name: string;
  readonly value: string;
  readonly tone: Tone;
  readonly online: boolean;
}

/** Everything one board shows. */
export interface Screen {
  readonly title: string;
  readonly position: string;
  readonly rows: ReadonlyArray<Row>;
  readonly note: string | undefined;
  readonly footer: string;
}

/** `ms` milliseconds as `just now`, `12s ago`, `3m ago` or `2h ago`. */
export const ago = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);

  return seconds < 5
    ? "just now"
    : seconds < 60
      ? `${seconds}s ago`
      : seconds < 3600
        ? `${Math.floor(seconds / 60)}m ago`
        : `${Math.floor(seconds / 3600)}h ago`;
};

const tones: ReadonlyArray<Tone> = ["yellow", "lightGrey", "orange"];

const shown = (board: Board, value: number) =>
  board._tag === "Stat" ? formatValue(board.stat, value) : formatCount(value);

/** Lays out board `index` of `count` from its result. `members`, if given, limits it to those names. */
export const screenOf = (input: {
  readonly board: Board;
  readonly result: Result | undefined;
  readonly index: number;
  readonly count: number;
  readonly rows: number;
  readonly now: number;
  readonly members: ReadonlyArray<string> | undefined;
}): Screen => {
  const { board, result, members } = input;
  const position = `${input.index + 1}/${input.count}`;
  const base = { title: board.title, position };

  if (result === undefined) {
    return { ...base, rows: [], note: "Loading...", footer: "" };
  }

  if (result._tag === "Failed") {
    return { ...base, rows: [], note: result.message, footer: "" };
  }

  const trusted = members === undefined ? undefined : new Set(members.map((name) => name.toLowerCase()));

  const entries = result.leaderboard.entries.filter(
    (entry) => trusted === undefined || trusted.has(entry.name.toLowerCase()),
  );

  const rows = entries.slice(0, Math.max(1, input.rows)).map((entry): Row => ({
    rank: `${entry.rank}.`,
    name: entry.name,
    value: shown(board, entry.value),
    tone: tones[entry.rank - 1] ?? "white",
    online: entry.online,
  }));

  const updated = `updated ${ago(input.now - result.leaderboard.updatedAt)}`;

  return {
    ...base,
    rows,
    note: rows.length === 0 ? "Nobody yet." : undefined,
    footer: members === undefined ? updated : `${updated} - team only`,
  };
};
