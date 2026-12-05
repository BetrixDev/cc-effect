import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";

/** A block state property's value. */
export type BlockStateValue = string | number | boolean;

/** A Block Reader (`block_reader`): reads the block in front of it. */
export interface BlockReader {
  readonly name: string;
  /** The block's registry name; `None` for air. */
  readonly block: Effect.Effect<Option.Option<string>, Peripheral.PeripheralFailure>;
  /** A block entity's saved data (NBT as a table); `None` for other blocks. */
  readonly data: Effect.Effect<Option.Option<Lua.LuaRecord>, Peripheral.PeripheralFailure>;
  /** The block's state properties (`facing`, `lit`, ...); `None` for air. */
  readonly states: Effect.Effect<
    Option.Option<Readonly<Record<string, BlockStateValue>>>,
    Peripheral.PeripheralFailure
  >;
  /** Whether the block has a block entity. */
  readonly isBlockEntity: Effect.Effect<boolean, Peripheral.PeripheralFailure>;
}

const stateValue: Lua.Decoder<BlockStateValue> = (value) =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? Option.some(value)
    : Option.none();

export const BlockReader = Peripheral.kind(["block_reader", "blockReader"], (device): BlockReader => ({
  name: device.name,
  block: device.get(
    Lua.map(Lua.string, (name) => (name === "none" ? Option.none() : Option.some(name))),
    "getBlockName",
  ),
  data: device.get(Lua.optional(Lua.record), "getBlockData"),
  states: device.get(Lua.optional(Lua.dict(stateValue)), "getBlockStates"),
  isBlockEntity: device.get(Lua.boolean, "isTileEntity"),
}));
