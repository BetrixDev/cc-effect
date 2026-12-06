/** What a storage network holds. */
export type Kind = "item" | "fluid" | "chemical";

/** Every kind, in tab order. */
export const kinds: ReadonlyArray<Kind> = ["item", "fluid", "chemical"];

const words = new Map<string, Kind>([
  ["item", "item"],
  ["items", "item"],
  ["fluid", "fluid"],
  ["fluids", "fluid"],
  ["chem", "chemical"],
  ["chems", "chemical"],
  ["chemical", "chemical"],
  ["chemicals", "chemical"],
]);

/** The kind a word in chat names (`items`, `fluid`, `chem`, ...), if any. */
export const kindOf = (word: string): Kind | undefined => words.get(word.toLowerCase());

/** A kind as a heading: `Items`, `Fluids`, `Chemicals`. */
export const plural = (kind: Kind): string =>
  kind === "item" ? "Items" : kind === "fluid" ? "Fluids" : "Chemicals";

/** What identifies a resource across kinds: `item minecraft:stone`. */
export const keyOf = (kind: Kind, id: string): string => `${kind} ${id}`;
