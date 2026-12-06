import type { JobLine, Report, RuleLine } from "../board/report.ts";
import { nameFromId } from "../domain/ids.ts";
import { keyOf } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import { bySeverity } from "../domain/status.ts";
import { gameClock } from "./state.ts";
import type { State } from "./state.ts";

/** The name the network shows for a resource, or one made from its id. */
export const nameOf = (state: State, kind: Kind, id: string) =>
  state.snapshot?.lists[kind]?.find((entry) => entry.id === id)?.name ?? nameFromId(id);

/** How much of a resource the network holds. */
export const countOf = (state: State, kind: Kind, id: string) =>
  state.snapshot?.lists[kind]?.find((entry) => entry.id === id)?.count ?? 0;

const jobLines = (state: State): ReadonlyArray<JobLine> => {
  const mine = new Set(state.tracked.map((tracked) => tracked.job.id));

  const ours = state.tracked.map((tracked): JobLine => ({
    kind: tracked.kind,
    id: tracked.id,
    name: tracked.name,
    amount: tracked.amount,
    progress: tracked.progress,
    by: tracked.by,
  }));

  const theirs = (state.snapshot?.tasks ?? [])
    .filter((task) => task.jobId === undefined || !mine.has(task.jobId))
    .map((task): JobLine => ({ ...task, by: undefined }));

  return [...ours, ...theirs];
};

/** What the board shows, as of `now`. */
export const toReport = (state: State, now: number): Report => {
  const rules = [...state.rules.values()]
    .map((rule): RuleLine => {
      const key = keyOf(rule.kind, rule.id);

      return {
        rule,
        name: nameOf(state, rule.kind, rule.id),
        count: countOf(state, rule.kind, rule.id),
        status: state.statuses.get(key) ?? { _tag: "Ok" },
      };
    })
    .toSorted((a, b) => {
      const order = bySeverity(a.status, b.status);

      return order === 0 ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : order;
    });

  return {
    now,
    clock: gameClock(),
    snapshot: state.snapshot,
    problem: state.problem,
    rates: state.rates,
    rules,
    jobs: jobLines(state),
    recent: state.recent,
    log: state.log,
    automation: !state.config.paused,
    pairing: state.pairing !== undefined && state.pairing.expiresAt > now ? state.pairing : undefined,
    shown: state.shown,
  };
};
