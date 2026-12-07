import { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";
import { opt, tagsOf } from "./fields.ts";
import type { ChemicalStack, FluidStack, ItemStack, SlotItemStack, Stack } from "../types/stacks.ts";

const base = (value: Lua.LuaValue) =>
  Option.map(Lua.record(value), (raw) => ({
    raw,
    head: Option.all({
      name: opt(raw, "name", Lua.string),
      count: opt(raw, "count", Lua.number),
      displayName: opt(raw, "displayName", Lua.string),
    }),
  })).pipe(
    Option.flatMap(({ raw, head }) =>
      Option.map(head, (fields) => ({
        ...fields,
        raw,
        tags: tagsOf(raw),
        fingerprint: Option.orElse(opt(raw, "fingerprint", Lua.string), () => opt(raw, "nbt", Lua.string)),
        isCraftable: opt(raw, "isCraftable", Lua.boolean),
      })),
    ),
  );

/** An item stack, as AP's `itemStackToObject` and the bridges give it. */
export const itemStack: Lua.Decoder<ItemStack> = (value) =>
  Option.flatMap(base(value), (stack) =>
    Option.map(opt(stack.raw, "maxStackSize", Lua.number), (maxStackSize): ItemStack => ({
      type: "item",
      ...stack,
      maxStackSize,
      components: opt(stack.raw, "components", Lua.record),
    })),
  );

/** An item stack with its `slot`. */
export const slotItemStack: Lua.Decoder<SlotItemStack> = (value) =>
  Option.flatMap(itemStack(value), (stack) =>
    Option.map(opt(stack.raw, "slot", Lua.number), (slot) => ({ ...stack, slot })),
  );

/** A fluid stack. */
export const fluidStack: Lua.Decoder<FluidStack> = (value) =>
  Option.map(base(value), (stack): FluidStack => ({
    type: "fluid",
    ...stack,
    components: opt(stack.raw, "components", Lua.record),
    fluidType: Option.orElse(opt(stack.raw, "fluidType", Lua.record), () =>
      opt(stack.raw, "type", Lua.record),
    ),
  }));

/** A Mekanism chemical stack. */
export const chemicalStack: Lua.Decoder<ChemicalStack> = (value) =>
  Option.map(base(value), (stack): ChemicalStack => ({
    type: "chemical",
    ...stack,
    isGaseous: opt(stack.raw, "isGaseous", Lua.boolean),
    isRadioactive: opt(stack.raw, "radioactivity", Lua.boolean),
  }));

/**
 * A stack of any type. AP doesn't say which in the table: items have a `maxStackSize`, chemicals
 * `isGaseous`, and fluids neither.
 */
export const stack: Lua.Decoder<Stack> = (value) =>
  Option.flatMap(Lua.record(value), (raw): Option.Option<Stack> => {
    if (raw["maxStackSize"] !== undefined) {
      return itemStack(raw);
    }

    return raw["isGaseous"] === undefined ? fluidStack(raw) : chemicalStack(raw);
  });
