import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { ClaimLink, formatValue, PlayerStats, Stat } from "../src/index.ts";
import type { Leaderboard } from "../src/index.ts";
import { some, trace } from "./trace.ts";

const board = (leaderboard: Leaderboard) =>
  `${leaderboard.total} ${leaderboard.entries
    .map((e) => `${e.rank}.${e.name}=${e.value}${e.online ? "*" : ""}${Option.isNone(e.uuid) ? "?" : ""}`)
    .join(",")}`;

const statsChecks = Effect.gen(function* () {
  const stats = yield* Peripheral.find(PlayerStats);

  yield* trace("players", stats.players, (players) =>
    players.map((p) => `${p.name}${p.online ? "*" : ""}`).join(","),
  );

  yield* trace("stat(Steve, playTime)", stats.stat("Steve", Stat.playTime), String);

  yield* trace("stat(alex, mined diamond_ore)", stats.stat("alex", Stat.mined("diamond_ore")), String);

  yield* trace("stat(Steve, jumps)", stats.stat("Steve", Stat.jumps), String);

  yield* trace("stat(Bob)", stats.stat("Bob", Stat.deaths), String);

  yield* trace("stat(Steve, bogus type)", stats.stat("Steve", { type: "bogus", id: "x" }), String);

  yield* trace("stats(Alex)", stats.stats("Alex"), (all) =>
    Object.keys(all["minecraft:mined"] ?? {}).length.toString(),
  );

  yield* trace("statTypes", stats.statTypes, (types) => types.join(","));

  yield* trace("statIds(mined)", stats.statIds("mined"), (ids) => ids.join(","));

  yield* trace("leaderboard(playTime)", stats.leaderboard(Stat.playTime), board);

  yield* trace("leaderboard(deaths)", stats.leaderboard(Stat.deaths), board);

  yield* trace("leaderboard(deaths, page 2)", stats.leaderboard(Stat.deaths, { limit: 1, offset: 1 }), board);

  yield* trace("updatedAt", stats.updatedAt, String);

  yield* trace("objectives", stats.objectives, (all) =>
    all.map((o) => `${o.name}:${o.displayName}`).join(","),
  );

  yield* trace("scoreLeaderboard(kills)", stats.scoreLeaderboard("kills"), board);

  yield* trace("scoreLeaderboard(nope)", stats.scoreLeaderboard("nope"), board);

  yield* trace("format playTime", Effect.succeed(formatValue(Stat.playTime, 144_000)), String);

  yield* trace("format walked", Effect.succeed(formatValue(Stat.walked, 512_345)), String);

  yield* trace("format mined", Effect.succeed(formatValue(Stat.mined("stone"), 1_234_567)), String);
});

const claimChecks = Effect.gen(function* () {
  const link = yield* Peripheral.find(ClaimLink);

  yield* trace("provider", link.provider, String);

  yield* trace("claim", link.claim, (claim) =>
    some(claim, (c) => `${c.team.name} ${c.team.color} party=${c.team.party} forced=${c.forceLoaded}`),
  );

  yield* trace("members", link.members, (members) => members.map((m) => `${m.name}:${m.rank}`).join(","));

  yield* trace("isTrusted(Alex)", link.isTrusted("Alex"), String);

  yield* trace("isTrusted(Herobrine)", link.isTrusted("Herobrine"), String);

  yield* trace("isTrusted(Bob)", link.isTrusted("Bob"), String);
});

const program = Effect.gen(function* () {
  const stats = yield* Peripheral.find(PlayerStats);
  const link = yield* Peripheral.find(ClaimLink);

  const updates = yield* Effect.forkChild(Stream.runHead(stats.updates));
  const chat = yield* Effect.forkChild(Stream.runHead(link.chat));
  const changes = yield* Effect.forkChild(Stream.runHead(link.changes));

  print("peripherals ready");

  yield* statsChecks;

  yield* claimChecks;

  yield* trace("update", Fiber.join(updates), (update) => some(update, String));

  yield* trace("chat", Fiber.join(chat), (message) => some(message, (m) => `${m.username}: ${m.message}`));

  yield* trace("change", Fiber.join(changes), (change) => some(change, (c) => `claimed=${c.claimed}`));

  print("peripherals done");
});

CcRuntime.runMain(program);
