import { parseAmount } from "../domain/amount.ts";
import { kindOf } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import { helpFor } from "./help.ts";
import type { Command, ConfigKey, Field, Parsed } from "./syntax.ts";

type Result =
  | { readonly _tag: "Ok"; readonly command: Command }
  | { readonly _tag: "Error"; readonly message: string };

const ok = (command: Command): Result => ({ _tag: "Ok", command });

const usage = (topic: string, problem?: string): Result => {
  const entry = helpFor(topic);
  const hint = entry === undefined ? "" : `Usage: ${entry.usage}`;

  return { _tag: "Error", message: problem === undefined ? hint : `${problem}. ${hint}`.trim() };
};

const fields: ReadonlyArray<Field> = ["goal", "limit", "batch"];

const isField = (word: string): word is Field => fields.some((field) => field === word);

const fieldWords = new Map<string, Field>([
  ["goal", "goal"],
  ["min", "goal"],
  ["limit", "limit"],
  ["max", "limit"],
  ["batch", "batch"],
]);

const clearWords = new Set(["off", "none", "clear", "-"]);

const parseSet = (kind: Kind, args: ReadonlyArray<string>): Result => {
  const [token, ...rest] = args;

  if (token === undefined || rest.length === 0) {
    return usage("set");
  }

  if (rest.length % 2 !== 0) {
    return usage("set", `'${rest.at(-1) ?? ""}' needs an amount`);
  }

  const changes: Array<{ readonly field: Field; readonly value: number | undefined }> = [];

  for (let index = 0; index < rest.length; index += 2) {
    const word = rest[index] ?? "";
    const text = rest[index + 1] ?? "";
    const field = fieldWords.get(word);

    if (field === undefined) {
      return usage("set", `'${word}' isn't goal, limit or batch`);
    }

    const value = clearWords.has(text) ? undefined : parseAmount(text, kind);

    if (value === undefined && !clearWords.has(text)) {
      return usage("set", `'${text}' isn't an amount`);
    }

    changes.push({ field, value });
  }

  return ok({ _tag: "Set", kind, token, changes });
};

const withId = (topic: string, args: ReadonlyArray<string>, make: (token: string) => Command): Result => {
  const [token] = args;

  return token === undefined || args.length > 1 ? usage(topic) : ok(make(token));
};

const parseResource = (kind: Kind, verb: string | undefined, args: ReadonlyArray<string>): Result => {
  switch (verb) {
    case "set":
      return parseSet(kind, args);
    case "unset":
    case "clear":
    case "remove": {
      const [token, field] = args;

      if (token === undefined || args.length > 2 || (field !== undefined && !isField(field))) {
        return usage("unset");
      }

      return ok({
        _tag: "Unset",
        kind,
        token,
        field: field !== undefined && isField(field) ? field : undefined,
      });
    }
    case "pause":
    case "resume":
      return withId("pause", args, (token) => ({ _tag: "Pause", kind, token, paused: verb === "pause" }));
    case "info":
      return withId("info", args, (token) => ({ _tag: "Info", kind, token }));
    case "cancel":
      return withId("cancel", args, (token) => ({ _tag: "Cancel", kind, token }));
    case "craft": {
      const [token, text] = args;
      const amount = text === undefined ? undefined : parseAmount(text, kind);

      return token === undefined || amount === undefined || amount <= 0 || args.length > 2
        ? usage("craft")
        : ok({ _tag: "Craft", kind, token, amount });
    }
    case "dump": {
      const [token, text] = args;
      const amount = text === "all" ? "all" : text === undefined ? undefined : parseAmount(text, kind);

      return token === undefined || amount === undefined || args.length > 2
        ? usage("dump")
        : ok({ _tag: "Dump", kind, token, amount });
    }
    case "find":
      return args.length === 0 ? usage("find") : ok({ _tag: "Find", kind, text: args.join(" ") });
    default:
      return {
        _tag: "Error",
        message: `What should I do with ${kind}s? Try set, unset, pause, resume, info, craft, cancel, dump or find.`,
      };
  }
};

const parseAdmin = (args: ReadonlyArray<string>): Result => {
  const [verb, player] = args;

  switch (verb) {
    case "claim":
      return player === undefined ? usage("admin") : ok({ _tag: "AdminClaim", code: player });
    case "pair":
      return ok({ _tag: "AdminPair" });
    case "add":
      return player === undefined ? usage("admin") : ok({ _tag: "AdminAdd", player });
    case "remove":
      return player === undefined ? usage("admin") : ok({ _tag: "AdminRemove", player });
    case "list":
    case undefined:
      return ok({ _tag: "AdminList" });
    default:
      return usage("admin");
  }
};

const configKeys: ReadonlyArray<ConfigKey> = ["dump", "interval", "range"];

const parseConfig = (args: ReadonlyArray<string>): Result => {
  const [key, ...value] = args;

  if (key === undefined) {
    return ok({ _tag: "ConfigShow" });
  }

  const found = configKeys.find((each) => each === key);

  return found === undefined || value.length === 0
    ? usage("config")
    : ok({ _tag: "ConfigSet", key: found, value: value.join(" ") });
};

const parseShow = (args: ReadonlyArray<string>): Result => {
  const [first, ...rest] = args;

  if (first === undefined || first === "clear" || first === "all") {
    return ok({ _tag: "Show", kind: undefined, filter: "" });
  }

  const kind = kindOf(first);

  return kind === undefined
    ? ok({ _tag: "Show", kind: undefined, filter: args.join(" ") })
    : ok({ _tag: "Show", kind, filter: rest.join(" ") });
};

const shorthands = new Set(["craft", "cancel", "dump", "info", "find", "set", "unset"]);

const parseWords = (words: ReadonlyArray<string>): Result => {
  const [head, ...args] = words;

  if (head === undefined || head === "help" || head === "?") {
    return ok({ _tag: "Help", topic: head === undefined ? undefined : args[0] });
  }

  const kind = kindOf(head);

  if (kind !== undefined) {
    const [verb, ...rest] = args;

    return parseResource(kind, verb, rest);
  }

  if (shorthands.has(head)) {
    return parseResource("item", head, args);
  }

  switch (head) {
    case "rules": {
      const page = args[0] === undefined ? 1 : Number.parseInt(args[0], 10);

      return Number.isNaN(page) || page < 1 ? usage("rules") : ok({ _tag: "Rules", page });
    }
    case "status":
      return ok({ _tag: "Status" });
    case "pause":
    case "resume":
      return args.length === 0
        ? ok({ _tag: "Automation", on: head === "resume" })
        : usage("automation", `To pause one rule, use !item ${head} <id>`);
    case "show":
      return parseShow(args);
    case "admin":
      return parseAdmin(args);
    case "config":
      return parseConfig(args);
    case "update":
      return ok({ _tag: "Update" });
    default:
      return { _tag: "Error", message: `Unknown command !${head}. Try !help.` };
  }
};

/**
 * Reads a chat message: `!` then words, any case. A leading `$` (AP's hidden messages, if the
 * Chat Box hands it over) is ignored. Anything else is not a command.
 */
export const parse = (message: string): Parsed => {
  const trimmed = message.trim();
  const text = trimmed.startsWith("$") ? trimmed.slice(1) : trimmed;

  if (!text.startsWith("!") || text.startsWith("!!")) {
    return { _tag: "NotCommand" };
  }

  const words = text
    .slice(1)
    .toLowerCase()
    .split(" ")
    .filter((word) => word.length > 0);

  const result = parseWords(words);

  return result._tag === "Ok"
    ? { _tag: "Command", command: result.command }
    : { _tag: "Invalid", message: result.message };
};
