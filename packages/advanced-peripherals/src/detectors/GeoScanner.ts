import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { cooldown, fuel } from "../internal/abilities.ts";
import type { Fuel } from "../internal/abilities.ts";
import { attempt } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";

/** A block a scan found, positioned relative to the scanner. */
export interface ScannedBlock {
  readonly name: string;
  /** Tags, as `<registry>/<tag>`: `minecraft:block/c:ores/iron`. */
  readonly tags: ReadonlyArray<string>;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * A Geo Scanner (`geo_scanner`): finds the blocks around it. Scans cost fuel past AP's free radius
 * and have a cooldown, which fails a scan with `ApCooldown`.
 */
export interface GeoScanner {
  readonly name: string;
  /** Every non-air block within `radius`. */
  readonly scan: (radius: number) => Effect.Effect<ReadonlyArray<ScannedBlock>, ApFailure>;
  /** How many of each ore block are in this chunk, by block name. */
  readonly analyzeChunk: Effect.Effect<Readonly<Record<string, number>>, ApFailure>;
  /** The fuel a scan of `radius` costs; `ApError` past the maximum radius. */
  readonly cost: (radius: number) => Effect.Effect<number, ApFailure>;
  /** Milliseconds until the next scan may run. */
  readonly cooldown: Effect.Effect<number, ApFailure>;
  readonly fuel: Fuel;
}

const scannedBlock: Lua.Decoder<ScannedBlock> = (value) => {
  const get = Lua.at(value);

  return Option.map(
    Option.all({
      name: get("name", Lua.string),
      x: get("x", Lua.number),
      y: get("y", Lua.number),
      z: get("z", Lua.number),
    }),
    (block) => ({ ...block, tags: Option.getOrElse(get("tags", Lua.strings), () => []) }),
  );
};

export const GeoScanner = Peripheral.kind(["geo_scanner", "geoScanner"], (device): GeoScanner => ({
  name: device.name,
  scan: (radius) => attempt(device, Lua.array(scannedBlock), "scan", radius),
  analyzeChunk: attempt(device, Lua.dict(Lua.number), "chunkAnalyze"),
  cost: (radius) => attempt(device, Lua.number, "cost", radius),
  cooldown: cooldown(device, "scanBlocks"),
  fuel: fuel(device),
}));
