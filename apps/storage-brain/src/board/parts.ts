import type { Line, Pager, Press } from "./segments.ts";
import { pad, seg, widthOf } from "./lines.ts";

/** A tab: highlighted when `active`. */
export const tab = (label: string, active: boolean, press: Press) =>
  seg(` ${label} `, { fg: active ? "black" : "white", bg: active ? "lightBlue" : "grey", press });

/** `left` with `right` pushed to the far end of a `width`-cell line. */
export const spread = (left: Line, right: Line, width: number): Line => {
  const room = width - widthOf(right);

  if (room < 4) {
    return pad(left, width);
  }

  return room < widthOf(left) + 1
    ? [...pad(left, room - 1), seg(" "), ...right]
    : [...pad(left, room), ...right];
};

/** A heading: the title in yellow, `right` at the far end. */
export const heading = (title: string, right: Line, width: number): Line =>
  spread([seg(title, { fg: "yellow" })], right, width);

/** Splits `groups` (each a few lines that belong together) into pages of at most `height` lines. */
export const paginate = (groups: ReadonlyArray<ReadonlyArray<Line>>, height: number) => {
  const pages: Array<Array<Line>> = [[]];

  for (const group of groups) {
    const current = pages.at(-1) ?? [];

    if (current.length > 0 && current.length + group.length > height) {
      pages.push(group.slice(0, height));
    } else {
      current.push(...group.slice(0, Math.max(0, height - current.length)));
    }
  }

  return pages;
};

/** The page to show for a page number that may be past either end: it wraps around. */
export const pageOf = <A>(pages: ReadonlyArray<A>, page: number) => {
  const index = ((page % pages.length) + pages.length) % pages.length;

  return { index, lines: pages[index] };
};

/** `< 2/7 >`, whose arrows turn the page; nothing when there is only one. */
export const pagerLine = (pager: Pager, index: number, count: number): Line =>
  count <= 1
    ? []
    : [
        seg(" < ", { bg: "grey", press: { _tag: "Page", pager, delta: -1 } }),
        seg(` ${index + 1}/${count} `),
        seg(" > ", { bg: "grey", press: { _tag: "Page", pager, delta: 1 } }),
      ];
