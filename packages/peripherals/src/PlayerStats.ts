import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { refined } from "./errors.ts";
import type { PeripheralsFailure } from "./errors.ts";
import type { Leaderboard, LeaderboardEntry, Objective, Page, Player } from "./leaderboard.ts";
import type { Stat } from "./stats.ts";

/**
 * A Stats Reader (`player_stats`): every player's vanilla statistics, online or not, and
 * leaderboards over them and over scoreboard objectives. The mod rereads stats on a timer (60s by
 * default) and `updates` emits after each read.
 */
export interface PlayerStats {
  readonly name: string;
  /** Every player listed, by name. */
  readonly players: Effect.Effect<ReadonlyArray<Player>, Peripheral.PeripheralFailure>;
  /** All of one player's non-zero stats, by type then id. */
  readonly stats: (
    player: string,
  ) => Effect.Effect<Readonly<Record<string, Readonly<Record<string, number>>>>, PeripheralsFailure>;
  /** One stat for one player (by name or UUID); 0 if they never did it. */
  readonly stat: (player: string, stat: Stat) => Effect.Effect<number, PeripheralsFailure>;
  /** Stat types at least one player has a value for. */
  readonly statTypes: Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /** Stat ids of `type` at least one player has a value for. */
  readonly statIds: (type: string) => Effect.Effect<ReadonlyArray<string>, PeripheralsFailure>;
  /** Players with a non-zero value for `stat`, high to low. */
  readonly leaderboard: (stat: Stat, page?: Page) => Effect.Effect<Leaderboard, PeripheralsFailure>;
  /** When the stats were last read, in ms since the epoch; 0 before the first read. */
  readonly updatedAt: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /** The scoreboard's objectives. */
  readonly objectives: Effect.Effect<ReadonlyArray<Objective>, Peripheral.PeripheralFailure>;
  /** A scoreboard objective's scores, high to low; zero and negative scores included. */
  readonly scoreLeaderboard: (
    objective: string,
    page?: Page,
  ) => Effect.Effect<Leaderboard, PeripheralsFailure>;
  /** Each time the mod rereads stats: the new `updatedAt`. */
  readonly updates: Stream.Stream<number>;
}

const player: Lua.Decoder<Player> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    name: get("name", Lua.string),
    uuid: get("uuid", Lua.string),
    online: get("online", Lua.boolean),
  });
};

const entry: Lua.Decoder<LeaderboardEntry> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    rank: get("rank", Lua.number),
    name: get("name", Lua.string),
    uuid: Option.map(get("uuid", Lua.string), (uuid) => (uuid === "" ? Option.none() : Option.some(uuid))),
    value: get("value", Lua.number),
    online: get("online", Lua.boolean),
  });
};

const leaderboard: Lua.Decoder<Leaderboard> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    entries: get("entries", Lua.array(entry)),
    total: get("total", Lua.number),
    updatedAt: get("updatedAt", Lua.number),
  });
};

const objective: Lua.Decoder<Objective> = (value) => {
  const get = Lua.at(value);

  return Option.all({ name: get("name", Lua.string), displayName: get("displayName", Lua.string) });
};

const stats = Lua.dict(Lua.dict(Lua.number));

const numberOf = (value: unknown) => (typeof value === "number" ? [value] : []);

export const PlayerStats = Peripheral.kind("player_stats", (device): PlayerStats => {
  const refine = refined(device.name);

  return {
    name: device.name,
    players: device.get(Lua.array(player), "getPlayers"),
    stats: (name) => refine(device.get(stats, "getStats", name)),
    stat: (name, { type, id }) => refine(device.get(Lua.number, "getStat", name, type, id)),
    statTypes: device.get(Lua.strings, "getStatTypes"),
    statIds: (type) => refine(device.get(Lua.strings, "getStatIds", type)),
    leaderboard: ({ type, id }, page) =>
      refine(device.get(leaderboard, "getLeaderboard", type, id, page?.limit ?? 10, page?.offset ?? 0)),
    updatedAt: device.get(Lua.number, "getUpdatedAt"),
    objectives: device.get(Lua.array(objective), "getObjectives"),
    scoreLeaderboard: (name, page) =>
      refine(device.get(leaderboard, "getScoreLeaderboard", name, page?.limit ?? 10, page?.offset ?? 0)),
    updates: device
      .events("player_stats_updated")
      .pipe(Stream.flatMap(([updatedAt]) => Stream.fromIterable(numberOf(updatedAt)))),
  };
});
