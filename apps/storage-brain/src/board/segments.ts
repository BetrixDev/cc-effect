import type { Kind } from "../domain/kinds.ts";
import type { SortKey } from "../domain/inventory.ts";

/** One of CC's 16 colours. */
export type Colour =
  | "white"
  | "orange"
  | "magenta"
  | "lightBlue"
  | "yellow"
  | "lime"
  | "pink"
  | "grey"
  | "lightGrey"
  | "cyan"
  | "purple"
  | "blue"
  | "brown"
  | "green"
  | "red"
  | "black";

/** A panel of the small-screen layout, which shows one at a time. */
export type Section = "storage" | "crafting" | "rules";

/** A panel that pages. */
export type Pager = "storage" | "crafting" | "rules";

/** What touching a cell does. */
export type Press =
  | { readonly _tag: "Kind"; readonly kind: Kind }
  | { readonly _tag: "Sort"; readonly key: SortKey }
  | { readonly _tag: "Page"; readonly pager: Pager; readonly delta: number }
  | { readonly _tag: "Section"; readonly section: Section };

/** A run of text in one colour, or a bar filled to `fill` (0..1). */
export type Segment =
  | {
      readonly _tag: "Text";
      readonly text: string;
      readonly fg: Colour | undefined;
      readonly bg: Colour | undefined;
      readonly press: Press | undefined;
    }
  | { readonly _tag: "Bar"; readonly width: number; readonly fill: number; readonly fg: Colour };

/** A screen line: segments whose widths add up to the line's. */
export type Line = ReadonlyArray<Segment>;
