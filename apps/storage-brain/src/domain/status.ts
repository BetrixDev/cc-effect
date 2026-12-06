/** Where a rule stands. */
export type Status =
  | { readonly _tag: "Ok" }
  | { readonly _tag: "Crafting"; readonly amount: number; readonly progress: number | undefined }
  | { readonly _tag: "Low"; readonly reason: string }
  | { readonly _tag: "Over"; readonly excess: number }
  | { readonly _tag: "Blocked"; readonly excess: number; readonly reason: string }
  | { readonly _tag: "Paused" };

/** What automation should do for a rule this round. */
export type Action =
  | { readonly _tag: "None" }
  | { readonly _tag: "Craft"; readonly amount: number }
  | { readonly _tag: "Dump"; readonly amount: number };

const backoffSteps = [30_000, 60_000, 120_000, 300_000];

/** How long to wait before crafting again after `failures` failures in a row: 30 s up to 5 min. */
export const backoff = (failures: number): number =>
  backoffSteps[Math.min(Math.max(failures, 1), backoffSteps.length) - 1] ?? 300_000;

const severity: Readonly<Record<Status["_tag"], number>> = {
  Low: 0,
  Blocked: 1,
  Over: 2,
  Crafting: 3,
  Ok: 4,
  Paused: 5,
};

/** Orders statuses most urgent first: low, blocked, over, crafting, ok, paused. */
export const bySeverity = (a: Status, b: Status): number => severity[a._tag] - severity[b._tag];
