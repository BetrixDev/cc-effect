/** How fast one socket may send frames: `burst` at once, refilled at `perSecond`. */
export interface ThrottleRate {
  readonly burst: number;
  readonly perSecond: number;
}

/** How often a throttled socket is reported to the dev side, so the warning does not become the flood. */
export const THROTTLE_NOTICE_INTERVAL_MS = 10_000;

/** Token bucket for one socket. Plain data, so hosts keep it wherever suits them. */
export interface ThrottleState {
  readonly tokens: number;
  readonly updatedAt: number;
  readonly noticedAt: number;
}

/** What to do with one frame: forward it, or drop it and maybe tell the dev side. */
export type ThrottleVerdict = "allow" | "drop" | "dropAndNotify";

/** Takes one token for a frame that arrived at `now`, returning the verdict and the next state. */
export const takeToken = (
  state: ThrottleState | undefined,
  rate: ThrottleRate,
  now: number,
): readonly [ThrottleVerdict, ThrottleState] => {
  const previous = state ?? { tokens: rate.burst, updatedAt: now, noticedAt: Number.NEGATIVE_INFINITY };
  const elapsed = Math.max(0, now - previous.updatedAt) / 1000;
  const tokens = Math.min(rate.burst, previous.tokens + elapsed * rate.perSecond);

  if (tokens >= 1) {
    return ["allow", { ...previous, tokens: tokens - 1, updatedAt: now }];
  }

  if (now - previous.noticedAt >= THROTTLE_NOTICE_INTERVAL_MS) {
    return ["dropAndNotify", { tokens, updatedAt: now, noticedAt: now }];
  }

  return ["drop", { ...previous, tokens, updatedAt: now }];
};
