import type { Kind } from "./kinds.ts";

/** One resource in storage (or one there is a pattern for, at 0). */
export interface Entry {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly craftable: boolean;
}

/** How full one kind's storage is, in items or millibuckets. */
export interface Usage {
  readonly used: number;
  readonly total: number;
}

/** A crafting task on the network, whoever started it. */
export interface Task {
  readonly kind: Kind;
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  readonly progress: number | undefined;
  readonly jobId: number | undefined;
}

/**
 * The storage network at one moment. A kind the network can't hold (chemicals without the addon)
 * has no list; the RS Bridge has no crafting CPUs.
 */
export interface Snapshot {
  readonly at: number;
  readonly bridge: "me" | "rs";
  readonly online: boolean;
  readonly lists: { readonly [K in Kind]: ReadonlyArray<Entry> | undefined };
  readonly usage: { readonly [K in Kind]: Usage | undefined };
  readonly energy: { readonly stored: number; readonly capacity: number; readonly usage: number } | undefined;
  readonly cpus: { readonly busy: number; readonly total: number } | undefined;
  readonly tasks: ReadonlyArray<Task>;
}

/** How a list is ordered. */
export type SortKey = "count" | "name" | "id";

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const then = (first: number, second: () => number) => (first === 0 ? second() : first);

const byName = (a: Entry, b: Entry) =>
  then(compareText(a.name.toLowerCase(), b.name.toLowerCase()), () => compareText(a.id, b.id));

const comparators: Readonly<Record<SortKey, (a: Entry, b: Entry) => number>> = {
  count: (a, b) => then(a.count - b.count, () => byName(a, b)),
  name: byName,
  id: (a, b) => compareText(a.id, b.id),
};

/**
 * The entries whose id or name contains `filter` (any case), sorted by `key`; `descending` reverses
 * the order. Entries at 0 (craftable, none stored) are left out unless a filter asks for them.
 */
export const arrange = (
  entries: ReadonlyArray<Entry>,
  options: { readonly key: SortKey; readonly descending: boolean; readonly filter: string },
): ReadonlyArray<Entry> => {
  const needle = options.filter.toLowerCase();
  const compare = comparators[options.key];

  const kept = entries.filter((entry) =>
    needle === ""
      ? entry.count > 0
      : entry.id.toLowerCase().includes(needle) || entry.name.toLowerCase().includes(needle),
  );

  return kept.toSorted((a, b) => (options.descending ? compare(b, a) : compare(a, b)));
};
