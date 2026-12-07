import { Files, Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { keyOf } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Rule } from "../domain/rules.ts";

const paths = {
  config: "/brain/config",
  rules: "/brain/rules",
  admins: "/brain/admins",
} as const;

/**
 * Settings from `/brain/config`. `dump` is where excess goes: an inventory's peripheral name or a
 * side of the computer (unset: the only inventory attached). `range`, in blocks, limits admin
 * commands to players that close to a Player Detector. `paused` is set by `!pause`.
 */
export interface Config {
  readonly dump: string | undefined;
  readonly interval: number;
  readonly range: number | undefined;
  readonly bridge: string | undefined;
  readonly monitor: string | undefined;
  readonly textScale: number;
  readonly source: string;
  readonly paused: boolean;
}

const defaultSource = "https://cc-effect.com/programs/storage-brain";

/** The settings when `/brain/config` sets nothing. */
export const defaultConfig: Config = {
  dump: undefined,
  interval: 5,
  range: undefined,
  bridge: undefined,
  monitor: undefined,
  textScale: 0.5,
  source: defaultSource,
  paused: false,
};

/** Who may change things: the owner, and admins (by UUID, with the name they had when added). */
export interface Admins {
  readonly owner: { readonly uuid: string; readonly name: string } | undefined;
  readonly admins: ReadonlyMap<string, string>;
}

const field = <A>(value: Lua.LuaValue, key: string, decode: Lua.Decoder<A>) =>
  Option.getOrUndefined(Lua.at(value)(key, decode));

const isKind = (value: string): value is Kind =>
  value === "item" || value === "fluid" || value === "chemical";

const decodeRule: Lua.Decoder<Rule> = (value) =>
  Option.flatMap(
    Option.all({
      kind: Option.filter(Lua.at(value)("kind", Lua.string), isKind),
      id: Lua.at(value)("id", Lua.string),
    }),
    ({ kind, id }) =>
      Option.some({
        kind,
        id,
        goal: field(value, "goal", Lua.number),
        limit: field(value, "limit", Lua.number),
        batch: field(value, "batch", Lua.number),
        paused: field(value, "paused", Lua.boolean) ?? false,
      }),
  );

const load = <A>(path: string, decode: (value: Lua.LuaValue) => A, fallback: A) =>
  Files.readValue(path).pipe(
    Effect.map(Option.match({ onNone: () => fallback, onSome: decode })),
    Effect.orElseSucceed(() => fallback),
  );

const loadConfig = load(
  paths.config,
  (value): Config => ({
    dump: field(value, "dump", Lua.string),
    interval: Math.max(1, field(value, "interval", Lua.number) ?? defaultConfig.interval),
    range: field(value, "range", Lua.number),
    bridge: field(value, "bridge", Lua.string),
    monitor: field(value, "monitor", Lua.string),
    textScale: field(value, "textScale", Lua.number) ?? defaultConfig.textScale,
    source: field(value, "source", Lua.string) ?? defaultSource,
    paused: field(value, "paused", Lua.boolean) ?? false,
  }),
  defaultConfig,
);

const loadRules = load(
  paths.rules,
  (value) => {
    const rules = new Map<string, Rule>();

    for (const [, item] of Lua.indexed(value)) {
      Option.map(decodeRule(item), (rule) => rules.set(keyOf(rule.kind, rule.id), rule));
    }

    return rules;
  },
  new Map<string, Rule>(),
);

const uuidOf = (raw: Lua.LuaValue) =>
  Option.filter(
    Lua.at(raw)("uuid", Lua.string),
    (uuid) => uuid.length === 36 && uuid.charAt(8) === "-" && uuid.charAt(23) === "-",
  );

const loadAdmins = load(
  paths.admins,
  (value): Admins => {
    const owner = Option.getOrUndefined(
      Lua.at(value)("owner", (raw) =>
        Option.all({ uuid: uuidOf(raw), name: Lua.at(raw)("name", Lua.string) }),
      ),
    );

    const admins = new Map<string, string>();

    for (const [, item] of Lua.indexed(Lua.at(value)("admins", Lua.record).pipe(Option.getOrUndefined))) {
      Option.map(
        Option.all({ uuid: uuidOf(item), name: Lua.at(item)("name", Lua.string) }),
        ({ uuid, name }) => admins.set(uuid, name),
      );
    }

    return { owner, admins };
  },
  { owner: undefined, admins: new Map<string, string>() },
);

/** Everything saved: settings, rules (by `keyOf`) and admins. Missing or broken files give defaults. */
export const loadAll = Effect.all({ config: loadConfig, rules: loadRules, admins: loadAdmins });

/** Saves `/brain/config`, `/brain/rules` or `/brain/admins`. */
export const save = {
  config: (config: Config) =>
    Files.writeValue(paths.config, {
      dump: config.dump,
      interval: config.interval,
      range: config.range,
      bridge: config.bridge,
      monitor: config.monitor,
      textScale: config.textScale,
      source: config.source === defaultSource ? undefined : config.source,
      paused: config.paused ? true : undefined,
    }),
  rules: (rules: ReadonlyMap<string, Rule>) =>
    Files.writeValue(
      paths.rules,
      [...rules.values()].map((rule) => ({
        kind: rule.kind,
        id: rule.id,
        goal: rule.goal,
        limit: rule.limit,
        batch: rule.batch,
        paused: rule.paused ? true : undefined,
      })),
    ),
  admins: (admins: Admins) =>
    Files.writeValue(paths.admins, {
      owner: admins.owner,
      admins: [...admins.admins].map(([uuid, name]) => ({ uuid, name })),
    }),
};
