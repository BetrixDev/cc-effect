import type { Role } from "./syntax.ts";

/** One line of `!help`: how to type a command, what it does, and who may. */
export interface HelpEntry {
  readonly topic: string;
  readonly usage: string;
  readonly summary: string;
  readonly role: Role;
}

/** Every command, in the order `!help` lists them. `<kind>` is `item`, `fluid` or `chem`. */
export const entries: ReadonlyArray<HelpEntry> = [
  {
    topic: "set",
    usage: "!<kind> set <id> [goal N] [limit N] [batch N]",
    summary: "Keep at least goal (crafting more), at most limit (dumping the rest). 'off' clears one.",
    role: "admin",
  },
  {
    topic: "unset",
    usage: "!<kind> unset <id> [goal|limit|batch]",
    summary: "Clear one field, or the whole rule.",
    role: "admin",
  },
  { topic: "pause", usage: "!<kind> pause|resume <id>", summary: "Stop or restart one rule.", role: "admin" },
  {
    topic: "info",
    usage: "!<kind> info <id>",
    summary: "Count, pattern, rule and status of one resource.",
    role: "anyone",
  },
  {
    topic: "craft",
    usage: "!<kind> craft <id> <N>",
    summary: "Craft once, with no rule. !craft is short for items.",
    role: "admin",
  },
  { topic: "cancel", usage: "!<kind> cancel <id>", summary: "Cancel the crafts making it.", role: "admin" },
  {
    topic: "dump",
    usage: "!<kind> dump <id> <N|all>",
    summary: "Export to the dump inventory.",
    role: "admin",
  },
  {
    topic: "find",
    usage: "!<kind> find <text>",
    summary: "The resources whose name or id contains text.",
    role: "anyone",
  },
  { topic: "rules", usage: "!rules [page]", summary: "List every rule and its status.", role: "anyone" },
  {
    topic: "status",
    usage: "!status",
    summary: "Storage, energy, CPUs and rules at a glance.",
    role: "anyone",
  },
  {
    topic: "automation",
    usage: "!pause | !resume",
    summary: "Stop or restart all crafting and dumping.",
    role: "admin",
  },
  {
    topic: "show",
    usage: "!show [items|fluids|chems] [text] | !show clear",
    summary: "Filter the monitor's storage list.",
    role: "admin",
  },
  {
    topic: "admin",
    usage: "!admin claim <code> | pair | add <player> | remove <player> | list",
    summary: "Who may change things.",
    role: "anyone",
  },
  {
    topic: "config",
    usage: "!config [dump <inventory>|interval <seconds>|range <blocks|off>]",
    summary: "Show or change settings.",
    role: "owner",
  },
  {
    topic: "update",
    usage: "!update",
    summary: "Download the latest Storage Brain and restart.",
    role: "owner",
  },
];

const aliases = new Map([
  ["resume", "pause"],
  ["clear", "unset"],
  ["remove", "unset"],
]);

/** The help entry for `topic` (a command name, or a word of one). */
export const helpFor = (topic: string): HelpEntry | undefined => {
  const word = topic.toLowerCase().replace("!", "");
  const wanted = aliases.get(word) ?? word;

  return entries.find((entry) => entry.topic === wanted);
};

/** Amounts, as `!help amounts` explains them. */
export const amountsHelp =
  "Amounts: 500, 10k, 1.5m, 2st (stacks). Fluids and chemicals in buckets: 64, 64b, 2kb, 500mb.";
