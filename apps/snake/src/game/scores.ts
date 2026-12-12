/** A leaderboard entry: three initials and a score. */
export interface Score {
  readonly name: string;
  readonly score: number;
}

/** How many scores the leaderboard keeps. */
export const top = 5;

/** Whether `score` makes the leaderboard: above 0, and the board has room or it beats the lowest. */
export const qualifies = (scores: ReadonlyArray<Score>, score: number) => {
  const lowest = scores[top - 1];

  return score > 0 && (lowest === undefined || score > lowest.score);
};

/** The leaderboard with `entry` in place, below earlier equal scores, cut to `top`. */
export const insert = (scores: ReadonlyArray<Score>, entry: Score): ReadonlyArray<Score> => {
  const below = scores.findIndex((each) => each.score < entry.score);
  const at = below === -1 ? scores.length : below;

  return [...scores.slice(0, at), entry, ...scores.slice(at)].slice(0, top);
};

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Initials from letter indexes (0 is A). */
export const initials = (letters: ReadonlyArray<number>) =>
  letters.map((letter) => alphabet.charAt(letter)).join("");
