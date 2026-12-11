import { Files, Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { keyOf } from "../domain/kinds.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Rule } from "../domain/rules.ts";

const paths = {
  config: "/brain/config",
  rules: "/brain/rules",
} as const;

/**
 * Settings from `/brain/config`. `dump` is where excess goes: an inventory's peripheral name or a
 * side of the computer (unset: the only inventory attached). `range`, in blocks, limits
 * commands that change things to players that close to a Player Detector. `paused` is set by `!pause`.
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

/** Everything saved: settings and rules (by `keyOf`). Missing or broken files give defaults. */
export const loadAll = Effect.all({ config: loadConfig, rules: loadRules });

/** Saves `/brain/config` or `/brain/rules`. */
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
};
