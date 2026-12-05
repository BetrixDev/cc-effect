import type { Lua } from "@cc-effect/cc";
import type * as Option from "effect/Option";
import type { ChemicalFilter, FluidFilter, ItemFilter } from "../types/filters.ts";
import type { Stack } from "../types/stacks.ts";

/**
 * A filter for any resource. A plain item filter (or a name, or a tag) lets AP find which type the
 * name belongs to; `{ item }`, `{ fluid }` or `{ chemical }` says.
 */
export type ResourceFilter =
  | ItemFilter
  | { readonly item: ItemFilter }
  | { readonly fluid: FluidFilter }
  | { readonly chemical: ChemicalFilter };

/** Which patterns: those taking `input`, making `output`, or both. */
export interface PatternFilter {
  readonly input?: ResourceFilter | undefined;
  readonly output?: ResourceFilter | undefined;
}

/** One ingredient of a pattern: any of `options` (the first is the usual one). */
export interface PatternInput {
  readonly options: ReadonlyArray<Stack>;
  /** AE2: how many of the ingredient the pattern takes per craft. */
  readonly multiplier: Option.Option<number>;
  readonly raw: Lua.LuaValue;
}

/** An autocrafting pattern. */
export interface Pattern {
  readonly primaryOutput: Option.Option<Stack>;
  readonly outputs: ReadonlyArray<Stack>;
  readonly inputs: ReadonlyArray<PatternInput>;
  /** AE2: `crafting`, `processing`, `smithing`, `stonecutting`; RS: its pattern type. */
  readonly patternType: string;
  /** RS: the pattern's id. */
  readonly id: Option.Option<string>;
  readonly raw: Lua.LuaRecord;
}
