import type { Position, ResourceType } from "../types/common.ts";
import type {
  ChemicalFilter,
  Components,
  FluidFilter,
  ItemFilter,
  SlotItemFilter,
} from "../types/filters.ts";

/** A filter as the table AP parses. */
export interface FilterTable {
  readonly type?: ResourceType | undefined;
  readonly name?: string | undefined;
  readonly fingerprint?: string | undefined;
  readonly nbtHash?: string | undefined;
  readonly count?: number | undefined;
  readonly amount?: number | undefined;
  readonly components?: Components | undefined;
  readonly fromSlot?: number | undefined;
  readonly toSlot?: number | undefined;
}

type AnyFilter = ItemFilter | SlotItemFilter | FluidFilter | ChemicalFilter;

const nameOfMatch = (input: Exclude<AnyFilter, string>) =>
  input.tag === undefined ? input.name : `#${input.tag}`;

/**
 * A filter as AP's table: tags get their `#`. Fields left `undefined` are `nil`, so absent, in the
 * Lua table. AP 0.8 reads a fingerprint from `nbtHash` and a fluid's or chemical's count from
 * `amount`, so both names are sent: each version ignores the other's.
 */
export const filter = (input: AnyFilter, type?: ResourceType): FilterTable =>
  typeof input === "string"
    ? { type, name: input }
    : {
        type,
        name: nameOfMatch(input),
        fingerprint: input.fingerprint,
        nbtHash: input.fingerprint,
        count: input.count,
        amount: input.count,
        components: "components" in input ? input.components : undefined,
        fromSlot: "fromSlot" in input ? input.fromSlot : undefined,
        toSlot: "toSlot" in input ? input.toSlot : undefined,
      };

/** A position as AP's `{ x, y, z }` table. */
export const position = ({ x, y, z }: Position): Position => ({ x, y, z });

/** The name of a peripheral, or of a handle to one. */
export const nameOf = (target: string | { readonly name: string }) =>
  typeof target === "string" ? target : target.name;
