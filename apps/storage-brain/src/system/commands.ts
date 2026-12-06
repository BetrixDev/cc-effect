import type { ChatMessage } from "@cc-effect/advanced-peripherals";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { amountsHelp, entries, helpFor } from "../commands/help.ts";
import { roleFor } from "../commands/syntax.ts";
import type { Command, Field } from "../commands/syntax.ts";
import { formatAmount, formatCount } from "../domain/amount.ts";
import { resolve } from "../domain/ids.ts";
import { arrange } from "../domain/inventory.ts";
import { keyOf, kinds, plural } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import { conflict } from "../domain/rules.ts";
import type { Rule } from "../domain/rules.ts";
import type { Status } from "../domain/status.ts";
import { adminCommand, permit } from "./admins.ts";
import type { Reply } from "./admins.ts";
import { dumpTarget, reasonOf } from "./automation.ts";
import { configCommand } from "./config.ts";
import type { Network } from "./network.ts";
import { logTo } from "./state.ts";
import { countOf, nameOf } from "./reporting.ts";
import type { State } from "./state.ts";
import { save } from "./store.ts";
import { withField } from "../domain/fields.ts";

const line = (text: string, tone: Reply["tone"] = "white"): Reply => ({ text, tone });

type Ref = SubscriptionRef.SubscriptionRef<State>;

const resolveIn = (state: State, kind: Kind, token: string) =>
  resolve(token, state.snapshot?.lists[kind] ?? []);

const unresolved = (kind: Kind, token: string, state: State): ReadonlyArray<Reply> | string => {
  const found = resolveIn(state, kind, token);

  switch (found._tag) {
    case "Found":
      return found.id;
    case "Ambiguous":
      return [line(`'${token}' could be: ${found.ids.join(", ")}. Use the full id.`, "yellow")];
    case "Unknown":
      return [line(`No ${kind} called '${token}'. Did you mean: ${found.suggestions.join(", ")}?`, "yellow")];
  }
};

const bounds = (rule: Rule) =>
  [
    rule.goal === undefined ? undefined : `goal ${formatAmount(rule.goal, rule.kind)}`,
    rule.limit === undefined ? undefined : `limit ${formatAmount(rule.limit, rule.kind)}`,
    rule.batch === undefined ? undefined : `batch ${formatAmount(rule.batch, rule.kind)}`,
    rule.paused ? "paused" : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(", ");

const statusText = (status: Status | undefined, kind: Kind) => {
  switch (status?._tag) {
    case undefined:
      return "checking on the next round";
    case "Ok":
      return "OK";
    case "Crafting":
      return `crafting ${formatAmount(status.amount, kind)}`;
    case "Low":
      return `low: ${status.reason}`;
    case "Over":
      return `over by ${formatAmount(status.excess, kind)}: dumping`;
    case "Blocked":
      return `over by ${formatAmount(status.excess, kind)}: ${status.reason}`;
    case "Paused":
      return "paused";
  }
};

const storeRules = (ref: Ref, change: (rules: Map<string, Rule>) => void) =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(ref);
    const rules = new Map(current.rules);

    change(rules);

    yield* SubscriptionRef.update(ref, (latest) => ({ ...latest, rules }));

    yield* save.rules(rules).pipe(Effect.orElseSucceed(() => undefined));
  });

const forget = (ref: Ref, key: string) =>
  SubscriptionRef.update(ref, (current) => {
    const failures = new Map(current.failures);
    const blocked = new Map(current.blocked);

    failures.delete(key);

    blocked.delete(key);

    return { ...current, failures, blocked };
  });

const setRule = (ref: Ref, sender: ChatMessage, command: Extract<Command, { readonly _tag: "Set" }>) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(command.kind, command.token, state);

    if (typeof id !== "string") {
      return id;
    }

    const key = keyOf(command.kind, id);

    const before: Rule = state.rules.get(key) ?? {
      kind: command.kind,
      id,
      goal: undefined,
      limit: undefined,
      batch: undefined,
      paused: false,
    };

    const rule = command.changes.reduce((next, { field, value }) => withField(next, field, value), before);
    const problem = conflict(rule.goal, rule.limit);

    if (problem !== undefined) {
      return [line(`Not saved: ${problem}.`, "red")];
    }

    const name = nameOf(state, command.kind, id);
    const empty = rule.goal === undefined && rule.limit === undefined;

    yield* storeRules(ref, (rules) => (empty ? rules.delete(key) : rules.set(key, rule)));

    yield* forget(ref, key);

    if (empty) {
      yield* logTo(ref, `${sender.username} removed the rule for ${name}`, "orange");

      return [line(`${name} has no rule now.`, "green")];
    }

    yield* logTo(ref, `${sender.username}: ${name} ${bounds(rule)}`, "lightBlue");

    const entry = state.snapshot?.lists[command.kind]?.find((each) => each.id === id);

    const notes = [
      entry === undefined ? line(`(${id} isn't in storage yet.)`, "gray") : undefined,
      rule.goal !== undefined && entry?.craftable !== true
        ? line("(There's no pattern for it, so it will show LOW below its goal.)", "gray")
        : undefined,
    ].filter((note) => note !== undefined);

    return [
      line(
        `${name}: ${bounds(rule)} (now ${formatAmount(countOf(state, command.kind, id), command.kind)}).`,
        "green",
      ),
      ...notes,
    ];
  });

const unsetRule = (ref: Ref, sender: ChatMessage, kind: Kind, token: string, field: Field | undefined) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(kind, token, state);

    if (typeof id !== "string") {
      return id;
    }

    const key = keyOf(kind, id);
    const rule = state.rules.get(key);

    if (rule === undefined) {
      return [line(`${nameOf(state, kind, id)} has no rule.`, "yellow")];
    }

    return yield* setRule(ref, sender, {
      _tag: "Set",
      kind,
      token: id,
      changes:
        field === undefined
          ? [
              { field: "goal", value: undefined },
              { field: "limit", value: undefined },
            ]
          : [{ field, value: undefined }],
    });
  });

const pauseRule = (ref: Ref, kind: Kind, token: string, paused: boolean) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(kind, token, state);

    if (typeof id !== "string") {
      return id;
    }

    const key = keyOf(kind, id);
    const rule = state.rules.get(key);

    if (rule === undefined) {
      return [line(`${nameOf(state, kind, id)} has no rule.`, "yellow")];
    }

    yield* storeRules(ref, (rules) => rules.set(key, { ...rule, paused }));

    return [line(`${nameOf(state, kind, id)} is ${paused ? "paused" : "running again"}.`, "green")];
  });

const info = (state: State, kind: Kind, token: string): ReadonlyArray<Reply> => {
  const id = unresolved(kind, token, state);

  if (typeof id !== "string") {
    return id;
  }

  const key = keyOf(kind, id);
  const entry = state.snapshot?.lists[kind]?.find((each) => each.id === id);
  const rule = state.rules.get(key);
  const rate = state.rates.get(key);
  const jobs = state.tracked.filter((tracked) => tracked.kind === kind && tracked.id === id);

  return [
    line(`${nameOf(state, kind, id)} (${id})`, "aqua"),
    line(
      `Stored: ${formatAmount(entry?.count ?? 0, kind)}${rate === undefined ? "" : `, ${rate >= 0 ? "+" : ""}${formatAmount(Math.round(rate), kind)}/min`}. ${entry?.craftable === true ? "Has a pattern." : "No pattern."}`,
    ),
    rule === undefined
      ? line("No rule.", "gray")
      : line(`Rule: ${bounds(rule)}. Status: ${statusText(state.statuses.get(key), kind)}.`),
    ...jobs.map((job) => line(`Crafting ${formatAmount(job.amount, kind)} for ${job.by}.`, "yellow")),
  ];
};

const craft = (ref: Ref, network: Network, sender: ChatMessage, kind: Kind, token: string, amount: number) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(kind, token, state);

    if (typeof id !== "string") {
      return id;
    }

    const name = nameOf(state, kind, id);
    const started = yield* Effect.result(network.craft(kind, id, amount));

    if (started._tag === "Failure") {
      return [line(`Can't craft ${name}: ${reasonOf(started.failure)}.`, "red")];
    }

    yield* SubscriptionRef.update(ref, (current) => ({
      ...current,
      tracked: [
        ...current.tracked,
        {
          job: started.success,
          kind,
          id,
          name,
          amount,
          ruleKey: undefined,
          by: sender.username,
          progress: undefined,
        },
      ],
    }));

    yield* logTo(ref, `${sender.username} asked for ${name} x${formatAmount(amount, kind)}`, "yellow");

    return [line(`Crafting ${name} x${formatAmount(amount, kind)}.`, "green")];
  });

const cancel = (ref: Ref, network: Network, kind: Kind, token: string) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(kind, token, state);

    if (typeof id !== "string") {
      return id;
    }

    const canceled = yield* Effect.result(network.cancel(kind, id));

    return canceled._tag === "Failure"
      ? [line(`Couldn't cancel: ${reasonOf(canceled.failure)}.`, "red")]
      : [line(`Canceled ${canceled.success} job(s) making ${nameOf(state, kind, id)}.`, "green")];
  });

const dump = (
  ref: Ref,
  network: Network,
  sender: ChatMessage,
  kind: Kind,
  token: string,
  amount: number | "all",
) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const id = unresolved(kind, token, state);

    if (typeof id !== "string") {
      return id;
    }

    const name = nameOf(state, kind, id);
    const wanted = amount === "all" ? countOf(state, kind, id) : amount;
    const target = yield* dumpTarget(state);

    if (target === undefined) {
      return [line("There's no dump inventory: attach one inventory, or set one with !config dump.", "red")];
    }

    const moved = yield* Effect.result(network.dump(kind, id, wanted, target));

    if (moved._tag === "Failure") {
      return [line(`Couldn't dump ${name}: ${reasonOf(moved.failure)}.`, "red")];
    }

    yield* logTo(ref, `${sender.username} dumped ${name} x${formatAmount(moved.success, kind)}`, "magenta");

    return [
      line(
        `Dumped ${formatAmount(moved.success, kind)} of ${formatAmount(wanted, kind)} ${name}${moved.success < wanted ? " (the dump inventory is full)" : ""}.`,
        moved.success < wanted ? "yellow" : "green",
      ),
    ];
  });

const find = (state: State, kind: Kind, text: string): ReadonlyArray<Reply> => {
  const found = arrange(state.snapshot?.lists[kind] ?? [], { key: "count", descending: true, filter: text });

  if (found.length === 0) {
    return [line(`No ${plural(kind).toLowerCase()} match '${text}'.`, "yellow")];
  }

  return [
    ...found
      .slice(0, 8)
      .map((entry) =>
        line(`${formatAmount(entry.count, kind)}  ${entry.name} (${entry.id})${entry.craftable ? " *" : ""}`),
      ),
    ...(found.length > 8 ? [line(`...and ${found.length - 8} more.`, "gray")] : []),
  ];
};

const rulesPage = (state: State, page: number): ReadonlyArray<Reply> => {
  const all = [...state.rules.entries()];
  const pages = Math.max(1, Math.ceil(all.length / 8));
  const shown = all.slice((page - 1) * 8, page * 8);

  if (all.length === 0) {
    return [line("No rules yet. Try: !item set stone goal 5k limit 20k", "yellow")];
  }

  return [
    line(`Rules, page ${Math.min(page, pages)} of ${pages}:`, "aqua"),
    ...shown.map(([key, rule]) =>
      line(
        `${nameOf(state, rule.kind, rule.id)}: ${formatAmount(countOf(state, rule.kind, rule.id), rule.kind)}, ${bounds(rule)} - ${statusText(state.statuses.get(key), rule.kind)}`,
      ),
    ),
  ];
};

const statusReport = (state: State): ReadonlyArray<Reply> => {
  const snapshot = state.snapshot;

  if (snapshot === undefined) {
    return [line(state.problem ?? "Still reading the network.", "yellow")];
  }

  const usage = kinds.flatMap((kind) => {
    const each = snapshot.usage[kind];

    return each === undefined || each.total <= 0
      ? []
      : [`${plural(kind)} ${Math.round((each.used / each.total) * 100)}%`];
  });

  const statuses = [...state.statuses.values()];
  const count = (tag: Status["_tag"]) => statuses.filter((status) => status._tag === tag).length;

  return [
    line(
      `${snapshot.bridge === "me" ? "ME" : "RS"} network ${snapshot.online ? "online" : "OFFLINE"}. ${state.config.paused ? "Automation PAUSED." : "Automation on."}`,
      "aqua",
    ),
    line(`Storage: ${usage.join(", ")}.`),
    snapshot.energy === undefined
      ? line("Energy: unknown.")
      : line(
          `Energy: ${formatCount(Math.round(snapshot.energy.stored))}/${formatCount(Math.round(snapshot.energy.capacity))}, using ${formatCount(Math.round(snapshot.energy.usage))}/t.`,
        ),
    snapshot.cpus === undefined
      ? line(`Crafting: ${snapshot.tasks.length} tasks.`)
      : line(`Crafting CPUs: ${snapshot.cpus.busy}/${snapshot.cpus.total} busy.`),
    line(
      `Rules: ${state.rules.size} (${count("Ok")} ok, ${count("Crafting")} crafting, ${count("Low")} low, ${count("Over") + count("Blocked")} over).`,
    ),
  ];
};

const help = (topic: string | undefined): ReadonlyArray<Reply> => {
  if (topic === "amounts") {
    return [line(amountsHelp)];
  }

  if (topic !== undefined) {
    const entry = helpFor(topic);

    return entry === undefined
      ? [line(`No help for '${topic}'. Try !help.`, "yellow")]
      : [
          line(entry.usage, "aqua"),
          line(entry.summary),
          ...(entry.topic === "set" || entry.topic === "craft" || entry.topic === "dump"
            ? [line(amountsHelp, "gray")]
            : []),
          line(
            entry.role === "anyone"
              ? "Anyone can use it."
              : `Only for the ${entry.role === "owner" ? "owner" : "owner and admins"}.`,
            "gray",
          ),
        ];
  }

  return [
    line("Storage Brain commands (<kind> is item, fluid or chem):", "aqua"),
    ...entries.map((entry) => line(entry.usage)),
    line("!help <command> for more, !help amounts for amounts.", "gray"),
  ];
};

const automation = (ref: Ref, sender: ChatMessage, on: boolean) =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const config = { ...state.config, paused: !on };

    yield* SubscriptionRef.update(ref, (current) => ({ ...current, config }));

    yield* save.config(config).pipe(Effect.orElseSucceed(() => undefined));

    yield* logTo(ref, `${sender.username} ${on ? "resumed" : "paused"} automation`, on ? "lime" : "orange");

    return [
      line(on ? "Automation is on." : "Automation is paused: no crafting or dumping for rules.", "green"),
    ];
  });

const show = (ref: Ref, kind: Kind | undefined, filter: string) =>
  Effect.as(
    SubscriptionRef.update(ref, (current) => ({
      ...current,
      shown: { kind, filter, seq: current.shown.seq + 1 },
    })),
    [line(filter === "" ? "The monitor shows everything." : `The monitor shows '${filter}'.`, "green")],
  );

/** Runs a command from chat, if `sender` may, and gives the reply. */
export const runCommand = (
  ref: Ref,
  network: Network,
  sender: ChatMessage,
  command: Command,
  update: Effect.Effect<ReadonlyArray<Reply>>,
): Effect.Effect<ReadonlyArray<Reply>> =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);
    const refused = yield* permit(state, sender, roleFor(command));

    if (refused !== undefined) {
      return [refused];
    }

    switch (command._tag) {
      case "Help":
        return help(command.topic);
      case "Set":
        return yield* setRule(ref, sender, command);
      case "Unset":
        return yield* unsetRule(ref, sender, command.kind, command.token, command.field);
      case "Pause":
        return yield* pauseRule(ref, command.kind, command.token, command.paused);
      case "Info":
        return info(state, command.kind, command.token);
      case "Craft":
        return yield* craft(ref, network, sender, command.kind, command.token, command.amount);
      case "Cancel":
        return yield* cancel(ref, network, command.kind, command.token);
      case "Dump":
        return yield* dump(ref, network, sender, command.kind, command.token, command.amount);
      case "Find":
        return find(state, command.kind, command.text);
      case "Rules":
        return rulesPage(state, command.page);
      case "Status":
        return statusReport(state);
      case "Automation":
        return yield* automation(ref, sender, command.on);
      case "Show":
        return yield* show(ref, command.kind, command.filter);
      case "ConfigShow":
      case "ConfigSet":
        return yield* configCommand(ref, command);
      case "Update":
        return yield* update;
      default:
        return yield* adminCommand(ref, sender, command);
    }
  });
