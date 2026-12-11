/** One line of `!help`: how to type a command, and what it does. */
export interface HelpEntry {
  readonly topic: string;
  readonly usage: string;
  readonly summary: string;
}

/** Every command, in the order `!help` lists them. `<kind>` is `item`, `fluid` or `chem`. */
export const entries: ReadonlyArray<HelpEntry> = [
  {
    topic: "set",
    usage: "!<kind> set <id> [goal N] [limit N] [batch N]",
    summary: "Keep at least goal (crafting more), at most limit (dumping the rest). 'off' clears one.",
  },
  {
    topic: "unset",
    usage: "!<kind> unset <id> [goal|limit|batch]",
    summary: "Clear one field, or the whole rule.",
  },
  { topic: "pause", usage: "!<kind> pause|resume <id>", summary: "Stop or restart one rule." },
  {
    topic: "info",
    usage: "!<kind> info <id>",
    summary: "Count, pattern, rule and status of one resource.",
  },
  {
    topic: "craft",
    usage: "!<kind> craft <id> <N>",
    summary: "Craft once, with no rule. !craft is short for items.",
  },
  { topic: "cancel", usage: "!<kind> cancel <id>", summary: "Cancel the crafts making it." },
  {
    topic: "dump",
    usage: "!<kind> dump <id> <N|all>",
    summary: "Export to the dump inventory.",
  },
  {
    topic: "find",
    usage: "!<kind> find <text>",
    summary: "The resources whose name or id contains text.",
  },
  { topic: "rules", usage: "!rules [page]", summary: "List every rule and its status." },
  {
    topic: "status",
    usage: "!status",
    summary: "Storage, energy, CPUs and rules at a glance.",
  },
  {
    topic: "automation",
    usage: "!pause | !resume",
    summary: "Stop or restart all crafting and dumping.",
  },
  {
    topic: "show",
    usage: "!show [items|fluids|chems] [text] | !show clear",
    summary: "Filter the monitor's storage list.",
  },
  {
    topic: "config",
    usage: "!config [dump <inventory>|interval <seconds>|range <blocks|off>]",
    summary: "Show or change settings.",
  },
  {
    topic: "update",
    usage: "!update",
    summary: "Download the latest Storage Brain and restart.",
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
