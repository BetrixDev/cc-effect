import { Events, Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { position } from "../internal/encode.ts";
import { hasMethod, isUuid } from "../internal/versions.ts";
import { dimensionChanges, playerJoins, playerLeaves } from "./PlayerEvents.ts";
import type { DimensionChange, PlayerJoin } from "./PlayerEvents.ts";
import type { Position } from "../types/common.ts";

/** Where a player is, and (if the server enables `morePlayerInformation`) more about them. */
export interface PlayerInfo {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly details: Option.Option<PlayerDetails>;
  readonly raw: Lua.LuaRecord;
}

/** What `PlayerInfo.details` has. */
export interface PlayerDetails {
  readonly uuid: string;
  readonly name: string;
  readonly dimension: string;
  readonly yaw: number;
  readonly pitch: number;
  readonly eyeHeight: number;
  readonly health: number;
  readonly maxHealth: number;
  readonly airSupply: number;
  readonly respawnPosition: Option.Option<Position>;
  readonly respawnDimension: string;
  readonly respawnAngle: number;
}

/** How precisely to give a player's position: decimal places, 0 (the default) to 4. */
export type Decimals = 0 | 1 | 2 | 3 | 4;

/**
 * A Player Detector (`player_detector`): who is online and where, within the server's configured
 * range, and join, leave, dimension and click events.
 */
export interface PlayerDetector {
  readonly name: string;
  /** Every player online (in this dimension, unless the server allows more). */
  readonly online: Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /**
   * Where `username` is; `None` if they are offline or out of range. Fails with
   * `PeripheralCallError` if the server disables `playerSpy`.
   */
  readonly player: (
    username: string,
    options?: { readonly decimals?: Decimals | undefined },
  ) => Effect.Effect<Option.Option<PlayerInfo>, Peripheral.PeripheralFailure>;
  /** Players within `range` blocks. */
  readonly inRange: (range: number) => Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /** Players inside the box between two absolute corners (each axis from the first to before the second). */
  readonly inArea: (
    from: Position,
    to: Position,
  ) => Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /** Players inside a box this many blocks wide, high and deep, centred on the detector. */
  readonly inCuboid: (
    width: number,
    height: number,
    depth: number,
  ) => Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /** Whether `username` (or, without one, any player) is within `range` blocks. */
  readonly isInRange: (
    range: number,
    username?: string,
  ) => Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Whether `username` (or any player) is inside the box between two absolute corners. */
  readonly isInArea: (
    from: Position,
    to: Position,
    username?: string,
  ) => Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Whether `username` (or any player) is inside a box centred on the detector. */
  readonly isInCuboid: (
    width: number,
    height: number,
    depth: number,
    username?: string,
  ) => Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Players right-clicking this detector. */
  readonly clicks: Stream.Stream<{ readonly username: string }>;
  /** Players joining the server. Once per detector attached. */
  readonly joins: Stream.Stream<PlayerJoin>;
  /** Players leaving the server. Once per detector attached. */
  readonly leaves: Stream.Stream<PlayerJoin>;
  /** Players changing dimension. Once per detector attached. */
  readonly dimensionChanges: Stream.Stream<DimensionChange>;
}

const details = (value: Lua.LuaValue): Option.Option<PlayerDetails> => {
  const get = Lua.at(value);

  return Option.all({
    uuid: get("uuid", Lua.string),
    name: get("name", Lua.string),
    dimension: get("dimension", Lua.string),
    yaw: get("yaw", Lua.number),
    pitch: get("pitch", Lua.number),
    eyeHeight: get("eyeHeight", Lua.number),
    health: get("health", Lua.number),
    maxHealth: get("maxHealth", Lua.number),
    airSupply: get("airSupply", Lua.number),
    respawnPosition: get("respawnPosition", Lua.optional(Lua.position)),
    respawnDimension: get("respawnDimension", Lua.string),
    respawnAngle: get("respawnAngle", Lua.number),
  });
};

const playerInfo: Lua.Decoder<PlayerInfo> = (value) =>
  Option.map(Option.all({ raw: Lua.record(value), at: Lua.position(value) }), ({ raw, at }) => ({
    ...at,
    details: details(raw),
    raw,
  }));

const rounded =
  (decimals: number) =>
  (info: PlayerInfo): PlayerInfo => {
    const scale = 10 ** decimals;
    const round = (n: number) => Math.floor(n * scale + 0.5) / scale;

    return { ...info, x: round(info.x), y: round(info.y), z: round(info.z) };
  };

const clickOf = (name: string, first: unknown, second: unknown, third: unknown) => {
  if (first === name && typeof second === "string" && isUuid(second) && typeof third === "string") {
    return [{ username: third }];
  }

  return typeof first === "string" && second === name ? [{ username: first }] : [];
};

const offline =
  <B>(fallback: B) =>
  <A>(
    self: Effect.Effect<A, Peripheral.PeripheralFailure>,
  ): Effect.Effect<A | B, Peripheral.PeripheralFailure> =>
    Effect.catchIf(
      self,
      (error) => error._tag === "PeripheralCallError" && error.message.includes("NullPointerException"),
      () => Effect.succeed(fallback),
    );

export const PlayerDetector = Peripheral.kind(
  ["player_detector", "playerDetector"],
  (device): PlayerDetector => {
    const names = (method: string, ...args: ReadonlyArray<unknown>) =>
      device.get(Lua.strings, method, ...args);

    const check = (method: string, ...args: ReadonlyArray<unknown>) =>
      device.get(Lua.boolean, method, ...args).pipe(offline(false));

    const modern = !hasMethod(device, "getPlayerPos");

    return {
      name: device.name,
      online: names("getOnlinePlayers"),
      player: (username, options) =>
        (modern
          ? device
              .get(Lua.optional(playerInfo), "getPlayer", username)
              .pipe(Effect.map(Option.map(rounded(options?.decimals ?? 0))))
          : device.get(Lua.optional(playerInfo), "getPlayerPos", username, options?.decimals ?? 0)
        ).pipe(offline(Option.none())),
      inRange: (range) => names("getPlayersInRange", range),
      inArea: (from, to) => names("getPlayersInCoords", position(from), position(to)),
      inCuboid: (width, height, depth) => names("getPlayersInCubic", width, height, depth),
      isInRange: (range, username) =>
        username === undefined ? check("isPlayersInRange", range) : check("isPlayerInRange", range, username),
      isInArea: (from, to, username) =>
        username === undefined
          ? check("isPlayersInCoords", position(from), position(to))
          : check("isPlayerInCoords", position(from), position(to), username),
      isInCuboid: (width, height, depth, username) =>
        username === undefined
          ? check("isPlayersInCubic", width, height, depth)
          : check("isPlayerInCubic", width, height, depth, username),
      clicks: Events.stream("playerClick").pipe(
        Stream.flatMap(([, first, second, third]) =>
          Stream.fromIterable(clickOf(device.name, first, second, third)),
        ),
      ),
      joins: playerJoins,
      leaves: playerLeaves,
      dimensionChanges,
    };
  },
);
