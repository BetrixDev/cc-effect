import { Lua } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import { createKind } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** A Sticker (`Create_Sticker`): extends to glue a contraption to the block in front of it. */
export interface Sticker {
  readonly name: string;
  readonly isExtended: Effect.Effect<boolean, CreateFailure>;
  /** Extended and stuck to a block. */
  readonly isAttached: Effect.Effect<boolean, CreateFailure>;
  /** `true` if it moved, `false` if it was already extended. */
  readonly extend: Effect.Effect<boolean, CreateFailure>;
  /** `true` if it moved, `false` if it was already retracted. */
  readonly retract: Effect.Effect<boolean, CreateFailure>;
  readonly toggle: Effect.Effect<boolean, CreateFailure>;
}

export const Sticker = createKind("Create_Sticker", (device): Sticker => ({
  name: device.name,
  isExtended: device.get(Lua.boolean, "isExtended"),
  isAttached: device.get(Lua.boolean, "isAttachedToBlock"),
  extend: device.get(Lua.boolean, "extend"),
  retract: device.get(Lua.boolean, "retract"),
  toggle: device.get(Lua.boolean, "toggle"),
}));
