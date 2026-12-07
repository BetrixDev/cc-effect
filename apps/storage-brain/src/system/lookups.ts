import { amountsHelp, entries, helpFor } from "../commands/help.ts";
import { formatAmount, formatCount } from "../domain/amount.ts";
import { arrange } from "../domain/inventory.ts";
import { kinds, plural } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Rule } from "../domain/rules.ts";
import type { Status } from "../domain/status.ts";
import type { Reply } from "./admins.ts";
import { countOf, nameOf } from "./reporting.ts";
import type { State } from "./state.ts";

const line = (text: string, tone: Reply["tone"] = "white"): Reply => ({ text, tone });

/** A rule's parts as text: `goal 5,000, limit 10.0k`. */
export const bounds = (rule: Rule) =>
  [
    rule.goal === undefined ? undefined : `goal ${formatAmount(rule.goal, rule.kind)}`,
    rule.limit === undefined ? undefined : `limit ${formatAmount(rule.limit, rule.kind)}`,
    rule.batch === undefined ? undefined : `batch ${formatAmount(rule.batch, rule.kind)}`,
    rule.paused ? "paused" : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(", ");

/** A status as a reply says it. */
export const statusText = (status: Status | undefined, kind: Kind) => {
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

/** `!find`: what matches `text`, most first. */
export const find = (state: State, kind: Kind, text: string): ReadonlyArray<Reply> => {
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

/** `!rules`: one page of rules, most urgent first. */
export const rulesPage = (state: State, page: number): ReadonlyArray<Reply> => {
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

/** `!status`: the network and the rules at a glance. */
export const statusReport = (state: State): ReadonlyArray<Reply> => {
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

/** `!help`, and `!help <command>`. */
export const help = (topic: string | undefined): ReadonlyArray<Reply> => {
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
