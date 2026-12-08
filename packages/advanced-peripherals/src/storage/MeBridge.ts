import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { attempt } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import { opt } from "../internal/fields.ts";
import { bridgeOf } from "../internal/bridge.ts";
import type { CraftableResources, Resources, StorageBridge } from "./StorageBridge.ts";
import type { Position } from "../types/common.ts";
import type { ChemicalFilter, FluidFilter, ItemFilter } from "../types/filters.ts";
import type { ChemicalStack, FluidStack, ItemStack } from "../types/stacks.ts";

/** Which crafting CPU runs a job; any free one if not given. */
export interface MeCraftOptions {
  readonly cpu?: string | undefined;
}

/** An AE2 storage cell in a drive. */
export interface MeCell {
  /** The cell item's name, e.g. `ae2:item_storage_cell_64k`. */
  readonly item: string;
  /** What it stores, e.g. `ae2:i` (items) or `ae2:f` (fluids). */
  readonly type: string;
  readonly bytes: number;
  readonly usedBytes: number;
  readonly bytesPerType: number;
  readonly totalTypes: number;
  /** AE2's default, `IGNORE_ALL`, for a cell AP 0.8 gives none for. */
  readonly fuzzyMode: string;
  readonly raw: Lua.LuaRecord;
}

/** An AE2 drive and the cells in it. */
export interface MeDrive {
  readonly name: string;
  readonly position: Position;
  readonly priority: number;
  readonly usedBytes: number;
  readonly totalBytes: number;
  readonly cells: ReadonlyArray<MeCell>;
  readonly raw: Lua.LuaRecord;
}

/** An AE2 crafting CPU. */
export interface CraftingCpu {
  readonly name: string;
  /** Bytes of storage. */
  readonly storage: number;
  readonly coProcessors: number;
  readonly isBusy: boolean;
  /** Which jobs it takes: `ANY`, `PLAYER_ONLY`, `MACHINE_ONLY`. */
  readonly selectionMode: string;
  readonly raw: Lua.LuaRecord;
}

/**
 * An ME Bridge (`me_bridge`): an Applied Energistics 2 network's storage, autocrafting and energy.
 * Chemicals need Applied Mekanistics, and can't be crafted through the bridge.
 */
export interface MeBridge extends StorageBridge {
  readonly items: CraftableResources<ItemStack, ItemFilter, MeCraftOptions>;
  readonly fluids: CraftableResources<FluidStack, FluidFilter, MeCraftOptions>;
  readonly chemicals: Resources<ChemicalStack, ChemicalFilter>;
  /** Every storage cell in the network's drives. */
  readonly cells: Effect.Effect<ReadonlyArray<MeCell>, ApFailure>;
  readonly drives: Effect.Effect<ReadonlyArray<MeDrive>, ApFailure>;
  readonly craftingCpus: Effect.Effect<ReadonlyArray<CraftingCpu>, ApFailure>;
  /** AE per tick flowing into the network, on average. */
  readonly energyInput: Effect.Effect<number, ApFailure>;
}

const cell: Lua.Decoder<MeCell> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        type: get("type", Lua.string),
        bytes: Option.orElse(get("bytes", Lua.number), () => get("maxBytes", Lua.number)),
        usedBytes: get("usedBytes", Lua.number),
        bytesPerType: get("bytesPerType", Lua.number),
        totalTypes: Option.orElse(get("totalTypes", Lua.number), () => get("maxTypes", Lua.number)),
        fuzzyMode: Option.orElse(get("fuzzyMode", Lua.string), () => Option.some("IGNORE_ALL")),
        item: get("item", Lua.field("name", Lua.string)),
      }),
      (fields) => ({ ...fields, raw }),
    );
  });

const drive: Lua.Decoder<MeDrive> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        name: get("name", Lua.string),
        position: get("position", Lua.position),
        priority: get("priority", Lua.number),
        usedBytes: get("usedBytes", Lua.number),
        totalBytes: get("totalBytes", Lua.number),
        cells: get("cells", Lua.array(cell)),
      }),
      (fields) => ({ ...fields, raw }),
    );
  });

const cpu: Lua.Decoder<CraftingCpu> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        storage: get("storage", Lua.number),
        coProcessors: get("coProcessors", Lua.number),
        isBusy: get("isBusy", Lua.boolean),
      }),
      (fields) => ({
        ...fields,
        name: Option.getOrElse(opt(raw, "name", Lua.string), () => "Unnamed"),
        selectionMode: Option.getOrElse(opt(raw, "selectionMode", Lua.string), () => "ANY"),
        raw,
      }),
    );
  });

const cpuArgs = (options: MeCraftOptions | undefined) => (options?.cpu === undefined ? [] : [options.cpu]);

export const MeBridge = Peripheral.kind(["me_bridge", "meBridge"], (device): MeBridge => {
  const bridge = bridgeOf(device, "ae");
  const { craft: _craft, craftable: _craftable, ...chemicals } = bridge.chemicals();

  return {
    ...bridge.shared,
    items: bridge.items(cpuArgs),
    fluids: bridge.fluids(cpuArgs),
    chemicals,
    cells: attempt(device, Lua.array(cell), "getCells"),
    drives: attempt(device, Lua.array(drive), "getDrives"),
    craftingCpus: attempt(device, Lua.array(cpu), "getCraftingCPUs"),
    energyInput: attempt(device, Lua.number, "getAverageEnergyInput"),
  };
});
