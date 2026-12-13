import * as Schema from "effect/Schema";

/** A leaderboard entry: three initials and a score. */
export const Score = Schema.Struct({ name: Schema.String, score: Schema.Finite });

export type Score = typeof Score.Type;

/** The leaderboard, highest first. */
export const Scores = Schema.Array(Score);

export type Scores = typeof Scores.Type;
