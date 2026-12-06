import type { Snapshot } from "./inventory.ts";
import { keyOf, kinds } from "./kinds.ts";

/** Counts at one moment, by `keyOf`. */
export interface Counts {
  readonly at: number;
  readonly counts: ReadonlyMap<string, number>;
}

/** Every resource's count in a snapshot, by `keyOf`. */
export const countsOf = (snapshot: Snapshot): Counts => {
  const counts = new Map<string, number>();

  for (const kind of kinds) {
    for (const entry of snapshot.lists[kind] ?? []) {
      counts.set(keyOf(kind, entry.id), entry.count);
    }
  }

  return { at: snapshot.at, counts };
};

/** How far back rates look. */
export const rateWindow = 60_000;

/**
 * Adds `latest` to `history`, dropping what is older than the window (keeping one sample from
 * before it to measure against), and gives each resource's change per minute since the oldest
 * sample kept. No rates until 15 seconds have passed.
 */
export const advance = (history: ReadonlyArray<Counts>, latest: Counts) => {
  const all = [...history, latest];
  const firstInside = all.findIndex((sample) => latest.at - sample.at <= rateWindow);
  const kept = all.slice(Math.max(0, firstInside - 1));
  const oldest = kept[0] ?? latest;
  const minutes = (latest.at - oldest.at) / 60_000;
  const rates = new Map<string, number>();

  if (minutes >= 0.25) {
    for (const [key, count] of latest.counts) {
      rates.set(key, (count - (oldest.counts.get(key) ?? 0)) / minutes);
    }

    for (const [key, count] of oldest.counts) {
      if (!latest.counts.has(key)) {
        rates.set(key, -count / minutes);
      }
    }
  }

  return { history: kept, rates };
};
