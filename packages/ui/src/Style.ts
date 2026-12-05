import type { Term } from "@cc-effect/cc";

/** A value the host keeps for a prop; anything else `effect/ui` sets is dropped. */
export type PropValue = string | number | boolean | readonly [number, number];

/** A length in cells, or `"fill"`: an equal share of the space its siblings leave. Unset: fit the content. */
export type Size = number | "fill";

/** Text and background colours; unset ones are inherited (text) or left as they are (background). */
export type Colours = {
  readonly fg?: Term.ColourName | undefined;
  readonly bg?: Term.ColourName | undefined;
};

/** Where text sits on its lines. */
export type TextStyle = Colours & {
  readonly width?: Size | undefined;
  readonly height?: Size | undefined;
  readonly textAlign?: "left" | "center" | "right" | undefined;
};

/**
 * A container's layout, as in CSS flexbox. `direction` defaults to `"column"` (a `button` is a
 * row); `align` places children across it (default `"stretch"`), `justify` along it. `padding` is
 * one number or `[vertical, horizontal]`.
 */
export type BoxStyle = TextStyle & {
  readonly direction?: "row" | "column" | undefined;
  readonly gap?: number | undefined;
  readonly padding?: number | readonly [vertical: number, horizontal: number] | undefined;
  readonly align?: "start" | "center" | "end" | "stretch" | undefined;
  readonly justify?: "start" | "center" | "end" | "between" | undefined;
};

/** A meter's size; `fg` colours the filled part (default lime), `bg` the rest (default grey). */
export type MeterStyle = Colours & {
  readonly width?: Size | undefined;
  readonly height?: Size | undefined;
};
