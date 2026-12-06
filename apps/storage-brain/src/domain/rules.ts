import type { Kind } from "./kinds.ts";
import type { Action, Status } from "./status.ts";

/**
 * A player's rule for one resource: craft up to `goal` when there is less, export down to `limit`
 * when there is more. `batch` caps how much one craft asks for. Amounts are items or millibuckets.
 */
export interface Rule {
  readonly kind: Kind;
  readonly id: string;
  readonly goal: number | undefined;
  readonly limit: number | undefined;
  readonly batch: number | undefined;
  readonly paused: boolean;
}

/** What `decide` knows besides the rule. */
export interface Situation {
  readonly count: number;
  readonly craftable: boolean;
  readonly crafting: { readonly amount: number; readonly progress: number | undefined } | undefined;
  readonly retryAt: number | undefined;
  readonly lastFailure: string | undefined;
  readonly dumpBlocked: string | undefined;
  readonly now: number;
  readonly automation: boolean;
}

/** A rule's status, and what automation should do about it. */
export interface Decision {
  readonly status: Status;
  readonly action: Action;
}

const none: Action = { _tag: "None" };

/**
 * One rule's status and next action. Over the limit, dump the excess (and say so if the last dump
 * fell short). Under the goal, wait for a craft already running, or for the retry time after a
 * failure; with no pattern there is nothing to do; otherwise craft the shortfall, at most `batch`
 * at a time. Paused rules, and every rule while automation is off, do nothing.
 */
export const decide = (rule: Rule, situation: Situation): Decision => {
  const { count } = situation;

  if (rule.paused || !situation.automation) {
    return { status: { _tag: "Paused" }, action: none };
  }

  if (rule.limit !== undefined && count > rule.limit) {
    const excess = count - rule.limit;

    return {
      status:
        situation.dumpBlocked === undefined
          ? { _tag: "Over", excess }
          : { _tag: "Blocked", excess, reason: situation.dumpBlocked },
      action: { _tag: "Dump", amount: excess },
    };
  }

  if (rule.goal === undefined || count >= rule.goal) {
    return { status: { _tag: "Ok" }, action: none };
  }

  if (situation.crafting !== undefined) {
    return { status: { _tag: "Crafting", ...situation.crafting }, action: none };
  }

  if (situation.retryAt !== undefined && situation.now < situation.retryAt) {
    return { status: { _tag: "Low", reason: situation.lastFailure ?? "waiting to retry" }, action: none };
  }

  if (!situation.craftable) {
    return { status: { _tag: "Low", reason: "no pattern" }, action: none };
  }

  const shortfall = rule.goal - count;
  const amount = rule.batch === undefined ? shortfall : Math.min(shortfall, rule.batch);

  return { status: { _tag: "Crafting", amount, progress: undefined }, action: { _tag: "Craft", amount } };
};

/** Checks a goal and limit together: the goal can't be above the limit. */
export const conflict = (goal: number | undefined, limit: number | undefined): string | undefined =>
  goal !== undefined && limit !== undefined && goal > limit
    ? `the goal (${goal}) is above the limit (${limit})`
    : undefined;
