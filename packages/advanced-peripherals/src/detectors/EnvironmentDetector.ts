import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { cooldown, fuel } from "../internal/abilities.ts";
import type { Fuel } from "../internal/abilities.ts";
import { attempt } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import { opt, tagsOf } from "../internal/fields.ts";
import type { Entity } from "../types/stacks.ts";

/** The moon's phase, 0 (full) to 7 (waxing gibbous). */
export type MoonPhase = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The phases' names, by phase. */
export const moonPhaseNames = [
  "full moon",
  "waning gibbous",
  "third quarter",
  "waning crescent",
  "new moon",
  "waxing crescent",
  "first quarter",
  "waxing gibbous",
] as const;

/** Whether a player may sleep, or why AP says they can't. */
export type SleepCheck =
  | { readonly canSleep: boolean }
  | { readonly canSleep: false; readonly reason: "player_not_online" | "not_allowed_in_dimension" };

/** An Environment Detector (`environment_detector`): the world around it. */
export interface EnvironmentDetector {
  readonly name: string;
  /** The biome's id, e.g. `minecraft:plains`. */
  readonly biome: Effect.Effect<string, Peripheral.PeripheralFailure>;
  /** The dimension's id, e.g. `minecraft:overworld`. */
  readonly dimension: Effect.Effect<string, Peripheral.PeripheralFailure>;
  /** Every dimension on the server, by path (`overworld`, `the_nether`, ...). */
  readonly dimensions: Effect.Effect<ReadonlyArray<string>, Peripheral.PeripheralFailure>;
  /** Light levels, 0 to 15, of the block above the detector. */
  readonly light: Effect.Effect<
    { readonly block: number; readonly sky: number; readonly day: number },
    Peripheral.PeripheralFailure
  >;
  /** The time of day in ticks, counting up across days (0 is sunrise of the first day). */
  readonly time: Effect.Effect<number, Peripheral.PeripheralFailure>;
  readonly weather: Effect.Effect<
    { readonly raining: boolean; readonly thundering: boolean; readonly sunny: boolean },
    Peripheral.PeripheralFailure
  >;
  /** The moon's phase; `None` outside the overworld. */
  readonly moonPhase: Effect.Effect<Option.Option<MoonPhase>, Peripheral.PeripheralFailure>;
  readonly isSlimeChunk: Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Whether it is night, so a bed works here. */
  readonly canSleepHere: Effect.Effect<boolean, ApFailure>;
  /** Whether `player` may sleep now. */
  readonly canSleep: (player: string) => Effect.Effect<SleepCheck, Peripheral.PeripheralFailure>;
  /** Radiation here, in Sv/h. Needs Mekanism: without it the call fails with `PeripheralCallError`. */
  readonly radiation: Effect.Effect<number, Peripheral.PeripheralFailure>;
  /**
   * Living entities within `radius` blocks, positioned relative to the detector. Costs fuel past
   * AP's free radius, and has a cooldown (`ApCooldown`).
   */
  readonly scanEntities: (radius: number) => Effect.Effect<ReadonlyArray<Entity>, ApFailure>;
  /** The fuel a scan of `radius` costs. */
  readonly scanCost: (radius: number) => Effect.Effect<number, ApFailure>;
  /** Milliseconds until `scanEntities` may run again. */
  readonly scanCooldown: Effect.Effect<number, ApFailure>;
  readonly fuel: Fuel;
}

const phase = Lua.literal(0, 1, 2, 3, 4, 5, 6, 7);

const entity: Lua.Decoder<Entity> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        id: get("id", Lua.number),
        uuid: get("uuid", Lua.string),
        name: get("name", Lua.string),
        isGlowing: get("isGlowing", Lua.boolean),
        isInWall: get("isInWall", Lua.boolean),
        canFreeze: get("canFreeze", Lua.boolean),
        x: get("x", Lua.number),
        y: get("y", Lua.number),
        z: get("z", Lua.number),
      }),
      (fields) => ({
        ...fields,
        tags: tagsOf(raw),
        health: opt(raw, "health", Lua.number),
        maxHealth: opt(raw, "maxHealth", Lua.number),
        isBaby: opt(raw, "baby", Lua.boolean),
        raw,
      }),
    );
  });

export const EnvironmentDetector = Peripheral.kind(
  ["environment_detector", "environmentDetector"],
  (device): EnvironmentDetector => {
    const number = (method: string) => device.get(Lua.number, method);
    const boolean = (method: string) => device.get(Lua.boolean, method);

    return {
      name: device.name,
      biome: device.get(Lua.string, "getBiome"),
      dimension: device.get(Lua.string, "getDimension"),
      dimensions: device.get(Lua.strings, "listDimensions"),
      light: Effect.all({
        block: number("getBlockLightLevel"),
        sky: number("getSkyLightLevel"),
        day: number("getDayLightLevel"),
      }),
      time: number("getTime"),
      weather: Effect.all({
        raining: boolean("isRaining"),
        thundering: boolean("isThunder"),
        sunny: boolean("isSunny"),
      }),
      moonPhase: Effect.all({
        id: device.get(phase, "getMoonId"),
        name: device.get(Lua.string, "getMoonName"),
      }).pipe(
        Effect.map(({ id, name }) =>
          string.find(name, "^Moon%.exe")[0] === undefined ? Option.some(id) : Option.none(),
        ),
      ),
      isSlimeChunk: boolean("isSlimeChunk"),
      canSleepHere: attempt(device, Lua.boolean, "canSleepHere"),
      canSleep: (player) =>
        Effect.map(device.call("canSleepPlayer", player), ([canSleep, reason]): SleepCheck =>
          reason === "player_not_online" || reason === "not_allowed_in_dimension"
            ? { canSleep: false, reason }
            : { canSleep: canSleep === true },
        ),
      radiation: number("getRadiationRaw"),
      scanEntities: (radius) => attempt(device, Lua.array(entity), "scanEntities", radius),
      scanCost: (radius) => attempt(device, Lua.number, "scanCost", radius),
      scanCooldown: cooldown(device, "scanEntities"),
      fuel: fuel(device),
    };
  },
);
