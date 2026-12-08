import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";

interface StackBase {
  /** Registry name, e.g. `minecraft:iron_ingot`. */
  readonly name: string;
  /** Items, or millibuckets for fluids and chemicals. */
  readonly count: number;
  readonly displayName: string;
  /** Tags, as `<registry>/<tag>`: `minecraft:item/c:ingots/iron`. */
  readonly tags: ReadonlyArray<string>;
  /** AP's hash of the stack (since 0.8, of its components), for an exact `{ fingerprint }` filter. */
  readonly fingerprint: Option.Option<string>;
  /** Whether a storage system has a pattern for it (only from ME and RS Bridges). */
  readonly isCraftable: Option.Option<boolean>;
  /** The whole table AP returned. */
  readonly raw: Lua.LuaRecord;
}

/** An item stack. */
export interface ItemStack extends StackBase {
  readonly type: "item";
  readonly maxStackSize: number;
  /** Data components that differ from the item's defaults. */
  readonly components: Option.Option<Lua.LuaRecord>;
}

/** An item stack in a slot of an inventory. */
export interface SlotItemStack extends ItemStack {
  readonly slot: number;
}

/** A fluid stack; `count` is in millibuckets. */
export interface FluidStack extends StackBase {
  readonly type: "fluid";
  readonly components: Option.Option<Lua.LuaRecord>;
  /** Viscosity, density, temperature and the rest. */
  readonly fluidType: Option.Option<Lua.LuaRecord>;
}

/** A Mekanism chemical stack; `count` is in millibuckets. */
export interface ChemicalStack extends StackBase {
  readonly type: "chemical";
  readonly isGaseous: Option.Option<boolean>;
  readonly isRadioactive: Option.Option<boolean>;
}

/** Any stack a storage system can hold. */
export type Stack = ItemStack | FluidStack | ChemicalStack;
