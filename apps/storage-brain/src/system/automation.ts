import type { ApFailure } from "@cc-effect/advanced-peripherals";
import { Inventory, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { LogLine } from "../board/report.ts";
import { formatAmount } from "../domain/amount.ts";
import { advance, countsOf } from "../domain/rates.ts";
import { decide } from "../domain/rules.ts";
import { backoff } from "../domain/status.ts";
import type { Rule } from "../domain/rules.ts";
import type { Status } from "../domain/status.ts";
import type { Network } from "./network.ts";
import { gameClock, logTo } from "./state.ts";
import { countOf, nameOf } from "./reporting.ts";
import type { State, Tracked } from "./state.ts";
import { withField } from "../domain/fields.ts";

/** An AP failure as a short reason: `NOT_CONNECTED`, `crafting CPU busy`, ... */
export const reasonOf = (error: ApFailure): string => {
  switch (error._tag) {
    case "ApError":
      return error.reason;
    case "ApCooldown":
      return `${error.operation} is on cooldown`;
    case "PeripheralDetached":
      return `${error.peripheral} was detached`;
    default:
      return error.message;
  }
};

const recentLine = (text: string, ok: boolean): LogLine => ({
  at: os.epoch("utc"),
  text: `${ok ? "+" : "x"} ${text} ${gameClock()}`,
  tone: ok ? "lime" : "red",
});

const missingText = (tracked: Tracked) =>
  tracked.job.missing.pipe(
    Effect.map((missing) =>
      missing.length === 0
        ? undefined
        : `missing ${missing
            .slice(0, 3)
            .map((stack) => `${stack.displayName} x${formatAmount(stack.count, stack.type)}`)
            .join(", ")}`,
    ),
    Effect.orElseSucceed(() => undefined),
  );

type Outcome =
  | { readonly _tag: "Running"; readonly tracked: Tracked }
  | { readonly _tag: "Done"; readonly tracked: Tracked }
  | { readonly _tag: "Failed"; readonly tracked: Tracked; readonly reason: string };

const follow = (tracked: Tracked) =>
  tracked.job.status.pipe(
    Effect.flatMap((status): Effect.Effect<Outcome> => {
      if (status.done) {
        return Effect.succeed({ _tag: "Done", tracked });
      }

      if (status.canceled || status.failed || status.calculationFailed) {
        const message = Option.getOrElse(status.message, () => (status.canceled ? "canceled" : "failed"));

        return Effect.map(missingText(tracked), (missing) => ({
          _tag: "Failed",
          tracked,
          reason: missing ?? message,
        }));
      }

      const progress = status.totalItems > 0 ? status.progress / status.totalItems : undefined;

      return Effect.succeed({ _tag: "Running", tracked: withField(tracked, "progress", progress) });
    }),
    Effect.orElseSucceed((): Outcome => ({ _tag: "Failed", tracked, reason: "the network forgot the job" })),
  );

const followJobs = (state: SubscriptionRef.SubscriptionRef<State>) =>
  Effect.gen(function* () {
    const { tracked } = yield* SubscriptionRef.get(state);
    const outcomes = yield* Effect.forEach(tracked, follow, { concurrency: "unbounded" });
    const now = os.epoch("utc");

    for (const outcome of outcomes) {
      const { name, amount, kind } = outcome.tracked;
      const label = `${name} x${formatAmount(amount, kind)}`;

      if (outcome._tag === "Done") {
        yield* logTo(state, `crafted ${label}`, "lime");
      }

      if (outcome._tag === "Failed") {
        yield* logTo(state, `craft failed: ${label} (${outcome.reason})`, "red");
      }
    }

    yield* SubscriptionRef.update(state, (current) => {
      const failures = new Map(current.failures);
      const finished: Array<LogLine> = [];

      for (const outcome of outcomes) {
        const { ruleKey, name, amount, kind } = outcome.tracked;
        const label = `${name} x${formatAmount(amount, kind)}`;

        if (outcome._tag === "Done") {
          finished.unshift(recentLine(label, true));

          if (ruleKey !== undefined) {
            failures.delete(ruleKey);
          }
        }

        if (outcome._tag === "Failed") {
          finished.unshift(recentLine(`${label}: ${outcome.reason}`, false));

          if (ruleKey !== undefined) {
            const count = (failures.get(ruleKey)?.count ?? 0) + 1;

            failures.set(ruleKey, { count, retryAt: now + backoff(count), reason: outcome.reason });
          }
        }
      }

      return {
        ...current,
        failures,
        recent: [...finished, ...current.recent].slice(0, 12),
        tracked: outcomes.flatMap((outcome) => (outcome._tag === "Running" ? [outcome.tracked] : [])),
      };
    });
  });

/** Where dumps go: the configured inventory, or else the only inventory attached to the computer. */
export const dumpTarget = (state: State): Effect.Effect<string | undefined> =>
  state.config.dump === undefined
    ? Effect.map(Peripheral.findAll(Inventory), (inventories) =>
        inventories.length === 1 ? inventories[0]?.name : undefined,
      )
    : Effect.succeed(state.config.dump);

const crafting = (current: State, rule: Rule, key: string) => {
  const mine = current.tracked.find((tracked) => tracked.ruleKey === key);

  if (mine !== undefined) {
    return { amount: mine.amount, progress: mine.progress };
  }

  const theirs = current.snapshot?.tasks.find((task) => task.kind === rule.kind && task.id === rule.id);

  return theirs === undefined ? undefined : { amount: theirs.amount, progress: theirs.progress };
};

const craftFor = (
  state: SubscriptionRef.SubscriptionRef<State>,
  network: Network,
  rule: Rule,
  key: string,
  amount: number,
) =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(state);
    const name = nameOf(current, rule.kind, rule.id);
    const started = yield* Effect.result(network.craft(rule.kind, rule.id, amount));

    if (started._tag === "Success") {
      const tracked: Tracked = {
        job: started.success,
        kind: rule.kind,
        id: rule.id,
        name,
        amount,
        ruleKey: key,
        by: "rule",
        progress: undefined,
      };

      yield* SubscriptionRef.update(state, (now) => ({ ...now, tracked: [...now.tracked, tracked] }));

      yield* logTo(state, `crafting ${name} x${formatAmount(amount, rule.kind)} for its goal`, "yellow");

      return;
    }

    const reason = reasonOf(started.failure);

    yield* SubscriptionRef.update(state, (now) => {
      const failures = new Map(now.failures);
      const count = (failures.get(key)?.count ?? 0) + 1;

      failures.set(key, { count, retryAt: os.epoch("utc") + backoff(count), reason });

      return { ...now, failures };
    });

    yield* logTo(state, `can't craft ${name}: ${reason}`, "red");
  });

const dumpFor = (
  state: SubscriptionRef.SubscriptionRef<State>,
  network: Network,
  rule: Rule,
  key: string,
  amount: number,
) =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(state);
    const target = yield* dumpTarget(current);
    const name = nameOf(current, rule.kind, rule.id);

    const moved =
      target === undefined
        ? { _tag: "Failure" as const, reason: "no dump inventory (see !config dump)" }
        : yield* network.dump(rule.kind, rule.id, amount, target).pipe(
            Effect.map((count) => ({ _tag: "Success" as const, count })),
            Effect.catch((error) => Effect.succeed({ _tag: "Failure" as const, reason: reasonOf(error) })),
          );

    const blocked =
      moved._tag === "Failure" ? moved.reason : moved.count < amount ? "dump inventory full" : undefined;

    yield* SubscriptionRef.update(state, (now) => {
      const next = new Map(now.blocked);

      if (blocked === undefined) {
        next.delete(key);
      } else {
        next.set(key, blocked);
      }

      return { ...now, blocked: next };
    });

    if (moved._tag === "Success" && moved.count > 0) {
      yield* logTo(state, `dumped ${name} x${formatAmount(moved.count, rule.kind)}`, "magenta");
    }

    const previously = current.blocked.get(key);

    if (blocked !== undefined && previously !== blocked) {
      yield* logTo(state, `can't dump ${name}: ${blocked}`, "red");
    }
  });

const applyRules = (state: SubscriptionRef.SubscriptionRef<State>, network: Network) =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(state);
    const now = os.epoch("utc");
    const statuses = new Map<string, Status>();
    const actions: Array<Effect.Effect<void>> = [];

    for (const [key, rule] of current.rules) {
      const failure = current.failures.get(key);
      const entry = current.snapshot?.lists[rule.kind]?.find((each) => each.id === rule.id);

      const { status, action } = decide(rule, {
        count: countOf(current, rule.kind, rule.id),
        craftable: entry?.craftable ?? false,
        crafting: crafting(current, rule, key),
        retryAt: failure?.retryAt,
        lastFailure: failure?.reason,
        dumpBlocked: current.blocked.get(key),
        now,
        automation: !current.config.paused,
      });

      statuses.set(key, status);

      if (action._tag === "Craft") {
        actions.push(craftFor(state, network, rule, key, action.amount));
      }

      if (action._tag === "Dump") {
        actions.push(dumpFor(state, network, rule, key, action.amount));
      }
    }

    yield* SubscriptionRef.update(state, (latest) => ({ ...latest, statuses }));

    yield* Effect.forEach(actions, (action) => action, { discard: true });
  });

/**
 * One round: read the network, update rates, follow the jobs Storage Brain started, then apply
 * every rule. A network that can't be read is reported as the board's problem, and the round ends.
 */
export const tick = (state: SubscriptionRef.SubscriptionRef<State>, network: Network) =>
  Effect.gen(function* () {
    const read = yield* Effect.result(network.snapshot);

    if (read._tag === "Failure") {
      const problem = `${network.name}: ${reasonOf(read.failure)}`;
      const before = yield* SubscriptionRef.get(state);

      yield* SubscriptionRef.update(state, (current) => withField(current, "problem", problem));

      if (before.problem !== problem) {
        yield* logTo(state, problem, "red");
      }

      return;
    }

    const snapshot = read.success;

    yield* SubscriptionRef.update(state, (current) => {
      const { history, rates } = advance(current.history, countsOf(snapshot));

      return withField(
        { ...current, snapshot, history, rates },
        "problem",
        snapshot.online ? undefined : `${network.name}: the network has no power`,
      );
    });

    yield* followJobs(state);

    if (snapshot.online) {
      yield* applyRules(state, network);
    }
  });
