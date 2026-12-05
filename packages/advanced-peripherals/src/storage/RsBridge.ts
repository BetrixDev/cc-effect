import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { attempt } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import { bridgeOf } from "../internal/bridge.ts";
import type { CraftableResources, StorageBridge } from "./StorageBridge.ts";
import type { Position, ResourceType } from "../types/common.ts";
import type { ChemicalFilter, FluidFilter, ItemFilter } from "../types/filters.ts";
import type { ChemicalStack, FluidStack, ItemStack } from "../types/stacks.ts";

/** A Refined Storage disk. */
export interface RsDisk {
  readonly used: number;
  readonly capacity: number;
  /** `NORMAL`, `NEAR_CAPACITY`, `FULL`, ... */
  readonly state: string;
  readonly type: Option.Option<ResourceType | "unknown">;
  readonly raw: Lua.LuaRecord;
}

/** A Refined Storage disk drive and the disks in it. */
export interface RsDrive {
  readonly position: Position;
  readonly priority: number;
  readonly used: number;
  readonly total: number;
  readonly disks: ReadonlyArray<RsDisk>;
  /** Filter mode: `ALLOW` or `BLOCK`. */
  readonly mode: string;
  /** `INSERT_EXTRACT`, `INSERT`, `EXTRACT`. */
  readonly accessType: string;
  readonly raw: Lua.LuaRecord;
}

/**
 * An RS Bridge (`rs_bridge`): a Refined Storage 2 network's storage, autocrafting and energy.
 * Chemicals need Refined Storage: Mekanism Integration.
 */
export interface RsBridge extends StorageBridge {
  readonly items: CraftableResources<ItemStack, ItemFilter>;
  readonly fluids: CraftableResources<FluidStack, FluidFilter>;
  readonly chemicals: CraftableResources<ChemicalStack, ChemicalFilter>;
  /** Every disk in the network's drives. */
  readonly disks: Effect.Effect<ReadonlyArray<RsDisk>, ApFailure>;
  readonly drives: Effect.Effect<ReadonlyArray<RsDrive>, ApFailure>;
}

const disk: Lua.Decoder<RsDisk> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        used: get("used", Lua.number),
        capacity: get("capacity", Lua.number),
        state: get("state", Lua.string),
      }),
      (fields) => ({
        ...fields,
        type: get("type", Lua.literal("item", "fluid", "chemical", "unknown")),
        raw,
      }),
    );
  });

const drive: Lua.Decoder<RsDrive> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        position: get("position", Lua.position),
        priority: get("priority", Lua.number),
        used: get("used", Lua.number),
        total: get("total", Lua.number),
        disks: get("disks", Lua.array(disk)),
        mode: get("mode", Lua.string),
        accessType: get("access_type", Lua.string),
      }),
      (fields) => ({ ...fields, raw }),
    );
  });

export const RsBridge = Peripheral.kind(["rs_bridge", "rsBridge"], (device): RsBridge => {
  const bridge = bridgeOf(device, "rs");

  return {
    ...bridge.shared,
    items: bridge.items(),
    fluids: bridge.fluids(),
    chemicals: bridge.chemicals(),
    disks: attempt(device, Lua.array(disk), "getCells"),
    drives: attempt(device, Lua.array(drive), "getDrives"),
  };
});
