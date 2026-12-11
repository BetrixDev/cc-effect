import type * as Option from "effect/Option";

/** A player the Stats Reader knows: online now, or with a stats file from an earlier visit. */
export interface Player {
  readonly name: string;
  readonly uuid: string;
  readonly online: boolean;
}

/** One row of a leaderboard. Tied values share a rank (1, 2, 2, 4). */
export interface LeaderboardEntry {
  readonly rank: number;
  readonly name: string;
  /** `None` for a scoreboard entry that isn't a known player, such as `#global`. */
  readonly uuid: Option.Option<string>;
  readonly value: number;
  readonly online: boolean;
}

/** A page of a leaderboard, high to low, and how many entries it has in all. */
export interface Leaderboard {
  readonly entries: ReadonlyArray<LeaderboardEntry>;
  readonly total: number;
  /** When the stats were read, in ms since the epoch. */
  readonly updatedAt: number;
}

/** A scoreboard objective. */
export interface Objective {
  readonly name: string;
  readonly displayName: string;
}

/** Which page of a leaderboard: `limit` rows (10 if not given) after skipping `offset`. */
export interface Page {
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
}
