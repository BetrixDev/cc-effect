import type { Colour, Line, Press, Segment } from "./segments.ts";

/** Text of exactly `width` cells: cut with `…` when too long, padded on the `align` side. */
export const fit = (text: string, width: number, align: "left" | "right" = "left"): string => {
  if (width <= 0) {
    return "";
  }

  if (text.length > width) {
    return width === 1 ? text.slice(0, 1) : `${text.slice(0, width - 1)}.`;
  }

  return align === "left" ? text.padEnd(width) : text.padStart(width);
};

/** A text segment. */
export const seg = (
  text: string,
  style: { readonly fg?: Colour; readonly bg?: Colour; readonly press?: Press } = {},
): Segment => ({ _tag: "Text", text, fg: style.fg, bg: style.bg, press: style.press });

/** A bar segment. */
export const bar = (width: number, fill: number, fg: Colour): Segment => ({
  _tag: "Bar",
  width,
  fill: Math.min(1, Math.max(0, fill)),
  fg,
});

/** How many cells a line takes. */
export const widthOf = (line: Line): number =>
  line.reduce((total, segment) => total + (segment._tag === "Bar" ? segment.width : segment.text.length), 0);

/** `line` cut or padded (with `bg`) to exactly `width` cells. */
export const pad = (line: Line, width: number, bg?: Colour): Line => {
  const result: Array<Segment> = [];
  let used = 0;

  for (const segment of line) {
    const size = segment._tag === "Bar" ? segment.width : segment.text.length;
    const room = width - used;

    if (room <= 0) {
      break;
    }

    if (size <= room) {
      result.push(segment);

      used += size;
    } else if (segment._tag === "Text") {
      result.push({ ...segment, text: fit(segment.text, room) });

      used = width;
    } else {
      result.push({ ...segment, width: room });

      used = width;
    }
  }

  return used < width ? [...result, seg(" ".repeat(width - used), bg === undefined ? {} : { bg })] : result;
};
