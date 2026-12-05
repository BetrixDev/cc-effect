import type { Term } from "@cc-effect/cc";
import { textOf, wrap } from "./Layout.ts";
import type { Rect, UiNode } from "./Layout.ts";

/** One terminal row as `blit` takes it: text, then text and background colours as hex digits. */
export interface Row {
  readonly text: string;
  readonly fg: string;
  readonly bg: string;
}

interface Grid {
  readonly width: number;
  readonly height: number;
  readonly text: Array<Array<string>>;
  readonly fg: Array<Array<string>>;
  readonly bg: Array<Array<string>>;
}

const BLIT: Readonly<Record<Term.ColourName, string>> = {
  white: "0",
  orange: "1",
  magenta: "2",
  lightBlue: "3",
  yellow: "4",
  lime: "5",
  pink: "6",
  grey: "7",
  lightGrey: "8",
  cyan: "9",
  purple: "a",
  blue: "b",
  brown: "c",
  green: "d",
  red: "e",
  black: "f",
};

const isColourName = (value: unknown): value is Term.ColourName =>
  typeof value === "string" && Object.hasOwn(BLIT, value);

const colourProp = (node: UiNode, name: string) => {
  const value = node.props[name];

  return isColourName(value) ? BLIT[value] : undefined;
};

const filled = (width: number, height: number, value: string) => {
  const rows: Array<Array<string>> = [];

  for (let y = 0; y < height; y += 1) {
    const row: Array<string> = [];

    for (let x = 0; x < width; x += 1) {
      row.push(value);
    }

    rows.push(row);
  }

  return rows;
};

const intersect = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);

  return {
    x,
    y,
    width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y),
  };
};

const inside = (clip: Rect, x: number, y: number) =>
  x >= clip.x && x < clip.x + clip.width && y >= clip.y && y < clip.y + clip.height;

const setCell = (grid: Grid, x: number, y: number, cell: { text?: string; fg?: string; bg?: string }) => {
  const row = y - 1;
  const column = x - 1;

  if (cell.text !== undefined) {
    (grid.text[row] ?? [])[column] = cell.text;
  }

  if (cell.fg !== undefined) {
    (grid.fg[row] ?? [])[column] = cell.fg;
  }

  if (cell.bg !== undefined) {
    (grid.bg[row] ?? [])[column] = cell.bg;
  }
};

const fill = (grid: Grid, rect: Rect, bg: string) => {
  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      setCell(grid, x, y, { text: " ", bg });
    }
  }
};

const textAlign = (node: UiNode) => {
  const own = node.props["textAlign"];

  return typeof own === "string" ? own : node.parent?.props["textAlign"];
};

const drawText = (grid: Grid, node: UiNode, clip: Rect, fg: string) => {
  const { rect } = node;
  const lines = wrap(textOf(node), rect.width);
  const align = textAlign(node);

  for (let index = 0; index < Math.min(lines.length, rect.height); index += 1) {
    const line = (lines[index] ?? "").slice(0, rect.width);
    const free = rect.width - line.length;
    const start = rect.x + (align === "center" ? Math.floor(free / 2) : align === "right" ? free : 0);

    for (let at = 0; at < line.length; at += 1) {
      const x = start + at;
      const y = rect.y + index;

      if (inside(clip, x, y)) {
        setCell(grid, x, y, { text: line.slice(at, at + 1), fg });
      }
    }
  }
};

const drawMeter = (grid: Grid, node: UiNode, clip: Rect) => {
  const { rect } = node;
  const raw = node.props["value"];
  const value = typeof raw === "number" ? Math.min(1, Math.max(0, raw)) : 0;
  const full = Math.round(value * rect.width);
  const on = colourProp(node, "fg") ?? BLIT.lime;
  const off = colourProp(node, "bg") ?? BLIT.grey;

  for (let y = clip.y; y < clip.y + clip.height; y += 1) {
    for (let x = clip.x; x < clip.x + clip.width; x += 1) {
      setCell(grid, x, y, { text: " ", bg: x < rect.x + full ? on : off });
    }
  }
};

const paint = (grid: Grid, node: UiNode, clip: Rect, inheritedFg: string) => {
  const area = intersect(node.rect, clip);
  const fg = colourProp(node, "fg") ?? inheritedFg;
  const bg = colourProp(node, "bg") ?? (node.tag === "button" ? BLIT.grey : undefined);

  if (node.tag === "meter") {
    drawMeter(grid, node, area);

    return;
  }

  if (bg !== undefined) {
    fill(grid, area, bg);
  }

  if (node.tag === "#text" || node.tag === "text") {
    drawText(grid, node, area, fg);

    return;
  }

  for (const child of node.children) {
    paint(grid, child, area, fg);
  }
};

/** Paints a laid-out tree on a `width` x `height` black screen, as rows for `blit`. */
export const render = (root: UiNode, width: number, height: number): ReadonlyArray<Row> => {
  const grid: Grid = {
    width,
    height,
    text: filled(width, height, " "),
    fg: filled(width, height, BLIT.white),
    bg: filled(width, height, BLIT.black),
  };

  paint(grid, root, { x: 1, y: 1, width, height }, BLIT.white);

  return grid.text.map((text, y) => ({
    text: text.join(""),
    fg: (grid.fg[y] ?? []).join(""),
    bg: (grid.bg[y] ?? []).join(""),
  }));
};

/** Indexes (0-based) of the rows of `next` that differ from `previous`; all of them without one. */
export const changedRows = (previous: ReadonlyArray<Row> | undefined, next: ReadonlyArray<Row>) =>
  next.flatMap((row, index) => {
    const before = previous?.[index];

    return before !== undefined && before.text === row.text && before.fg === row.fg && before.bg === row.bg
      ? []
      : [index];
  });
