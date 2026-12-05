import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import { confirm } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import type { NbtCompound } from "../types/common.ts";

/**
 * An NBT Storage (`nbt_storage`): a block that keeps one NBT compound, up to a configured size,
 * across restarts.
 */
export interface NbtStorage {
  readonly name: string;
  /** What is stored, as a table (`{}` when empty). */
  readonly read: Effect.Effect<Lua.LuaRecord, Peripheral.PeripheralFailure>;
  /**
   * Replaces what is stored: a table, or SNBT/JSON text. Fails with `ApError` if it is too big or
   * doesn't parse.
   */
  readonly write: (data: NbtCompound | string) => Effect.Effect<void, ApFailure>;
}

export const NbtStorage = Peripheral.kind(["nbt_storage", "nbtStorage"], (device): NbtStorage => ({
  name: device.name,
  read: device.get(Lua.record, "read"),
  write: (data) =>
    typeof data === "string" ? confirm(device, "writeJson", data) : confirm(device, "writeTable", data),
}));
