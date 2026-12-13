import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";
import type { PropValue } from "./Style.ts";

/** A rectangle of cells, 1-based as CC's terminal is. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A node of the tree the host keeps: an element (`box`, `text`, `button`, `meter`, or the mount's
 * `root`) or a text node (`#text`). Layout reads its `props` and writes its `rect`; the host keeps
 * the element's event handlers and the renderer's `dispatch` on it.
 */
export interface UiNode {
  readonly tag: string;
  text: string;
  props: Readonly<Record<string, PropValue>>;
  parent: UiNode | undefined;
  readonly children: Array<UiNode>;
  rect: Rect;
  handlers: Readonly<Record<string, View.Handler<unknown, unknown>>>;
  dispatch: Renderer.Dispatch | undefined;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

const numberProp = (node: UiNode, name: string) => {
  const value = node.props[name];

  return typeof value === "number" ? Math.max(0, Math.floor(value)) : undefined;
};

const sizeProp = (node: UiNode, name: string) => {
  const value = node.props[name];

  return value === "fill" ? "fill" : typeof value === "number" ? Math.max(0, Math.floor(value)) : undefined;
};

const stringProp = (node: UiNode, name: string) => {
  const value = node.props[name];

  return typeof value === "string" ? value : undefined;
};

const isText = (node: UiNode) => node.tag === "#text" || node.tag === "text";

const padding = (node: UiNode) => {
  const value = node.props["padding"];

  if (typeof value === "object") {
    const [y, x] = value;

    return { y: Math.max(0, Math.floor(y)), x: Math.max(0, Math.floor(x)) };
  }

  const all = numberProp(node, "padding");

  return all === undefined ? { y: 0, x: node.tag === "button" ? 1 : 0 } : { y: all, x: all };
};

const isRow = (node: UiNode) => node.tag === "button" || stringProp(node, "direction") === "row";

/** The text of a node: its own for a text node, else its descendants' joined. */
export const textOf = (node: UiNode): string =>
  node.tag === "#text" ? node.text : node.children.map(textOf).join("");

const breakWord = (word: string, width: number) => {
  const pieces: Array<string> = [];

  for (let at = 0; at < word.length; at += width) {
    pieces.push(word.slice(at, at + width));
  }

  return pieces;
};

const wrapParagraph = (paragraph: string, width: number) => {
  const lines: Array<string> = [];
  let line = "";

  for (const [index, word] of paragraph.split(" ").entries()) {
    const joined = index === 0 ? word : `${line} ${word}`;

    if (joined.length <= width) {
      line = joined;
    } else if (word.length > width) {
      if (line !== "") {
        lines.push(line);
      }

      const pieces = breakWord(word, width);

      lines.push(...pieces.slice(0, -1));

      line = pieces.at(-1) ?? "";
    } else {
      lines.push(line);

      line = word;
    }
  }

  lines.push(line);

  return lines;
};

/** Splits text into lines on `\n`, then word-wraps each to `width` (unwrapped when `width` < 1). */
export const wrap = (text: string, width: number): ReadonlyArray<string> =>
  text.split("\n").flatMap((paragraph) => (width < 1 ? [paragraph] : wrapParagraph(paragraph, width)));

const measureText = (node: UiNode, maxWidth: number): Size => {
  const content = textOf(node);

  if (content === "") {
    return { width: 0, height: 0 };
  }

  const lines = wrap(content, maxWidth);

  return { width: Math.max(...lines.map((line) => line.length)), height: lines.length };
};

const withFixed = (node: UiNode, size: Size): Size => {
  const width = sizeProp(node, "width");
  const height = sizeProp(node, "height");

  return {
    width: typeof width === "number" ? width : size.width,
    height: typeof height === "number" ? height : size.height,
  };
};

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);

const measure = (node: UiNode, maxWidth: number): Size => {
  if (isText(node)) {
    return withFixed(node, measureText(node, maxWidth));
  }

  if (node.tag === "meter") {
    return withFixed(node, { width: 10, height: 1 });
  }

  const pad = padding(node);
  const gap = numberProp(node, "gap") ?? 0;
  const inner = maxWidth - pad.x * 2;
  const sizes = node.children.map((child) => measure(child, inner));
  const gaps = gap * Math.max(0, sizes.length - 1);
  const widths = sizes.map((size) => size.width);
  const heights = sizes.map((size) => size.height);
  const row = isRow(node);

  return withFixed(node, {
    width: (row ? sum(widths) + gaps : Math.max(0, ...widths)) + pad.x * 2,
    height: (row ? Math.max(0, ...heights) : sum(heights) + gaps) + pad.y * 2,
  });
};

const share = (free: number, fills: number) => {
  const each = Math.floor(free / fills);
  const shares: Array<number> = [];

  for (let index = 0; index < fills; index += 1) {
    shares.push(each + (index < free - each * fills ? 1 : 0));
  }

  return shares;
};

const offsets = (node: UiNode, free: number, count: number) => {
  const justify = stringProp(node, "justify");

  if (free <= 0 || count === 0) {
    return { start: 0, between: 0, extra: 0 };
  }

  if (justify === "center") {
    return { start: Math.floor(free / 2), between: 0, extra: 0 };
  }

  if (justify === "end") {
    return { start: free, between: 0, extra: 0 };
  }

  if (justify === "between" && count > 1) {
    const between = Math.floor(free / (count - 1));

    return { start: 0, between, extra: free - between * (count - 1) };
  }

  return { start: 0, between: 0, extra: 0 };
};

const crossPlacement = (node: UiNode, child: UiNode, natural: number, available: number) => {
  const spec = sizeProp(child, isRow(node) ? "height" : "width");
  const align = stringProp(node, "align") ?? "stretch";

  const size =
    typeof spec === "number"
      ? Math.min(spec, available)
      : spec === "fill" || align === "stretch"
        ? available
        : Math.min(natural, available);

  const offset =
    align === "center" ? Math.floor((available - size) / 2) : align === "end" ? available - size : 0;

  return { size, offset };
};

const place = (node: UiNode, rect: Rect) => {
  node.rect = rect;

  if (isText(node) || node.tag === "meter") {
    return;
  }

  const pad = padding(node);
  const gap = numberProp(node, "gap") ?? 0;
  const row = isRow(node);

  const inner = {
    x: rect.x + pad.x,
    y: rect.y + pad.y,
    width: Math.max(0, rect.width - pad.x * 2),
    height: Math.max(0, rect.height - pad.y * 2),
  };

  const main = row ? inner.width : inner.height;
  const cross = row ? inner.height : inner.width;
  const kids = node.children;
  const natural = kids.map((child) => measure(child, inner.width));
  const specs = kids.map((child) => sizeProp(child, row ? "width" : "height") ?? "fit");

  const base = kids.map((_, index) => {
    const spec = specs[index];
    const size = natural[index] ?? { width: 0, height: 0 };

    return typeof spec === "number" ? spec : spec === "fill" ? 0 : row ? size.width : size.height;
  });

  const fills = specs.filter((spec) => spec === "fill").length;
  const free = main - base.reduce((total, size) => total + size, 0) - gap * Math.max(0, kids.length - 1);

  if (fills > 0) {
    const shares = share(Math.max(0, free), fills);
    let next = 0;

    specs.forEach((spec, index) => {
      if (spec === "fill") {
        base[index] = shares[next] ?? 0;

        next += 1;
      }
    });
  }

  const spacing = offsets(node, fills > 0 ? 0 : free, kids.length);
  let at = spacing.start;

  kids.forEach((child, index) => {
    const size = natural[index] ?? { width: 0, height: 0 };
    const length = Math.max(0, Math.min(base[index] ?? 0, main - at));
    const placed = crossPlacement(node, child, row ? size.height : size.width, cross);

    place(
      child,
      row
        ? { x: inner.x + at, y: inner.y + placed.offset, width: length, height: placed.size }
        : { x: inner.x + placed.offset, y: inner.y + at, width: placed.size, height: length },
    );

    at += length + gap + spacing.between + (index < spacing.extra ? 1 : 0);
  });
};

/** Lays out `root` and its descendants in a `width` x `height` terminal, setting each node's `rect`. */
export const layout = (root: UiNode, width: number, height: number) => {
  place(root, { x: 1, y: 1, width, height });
};

const contains = (rect: Rect, x: number, y: number) =>
  x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;

/** The innermost node at cell (`x`, `y`), searching later siblings first, as they paint on top. */
export const nodeAt = (root: UiNode, x: number, y: number): UiNode | undefined => {
  if (!contains(root.rect, x, y)) {
    return undefined;
  }

  for (let index = root.children.length - 1; index >= 0; index -= 1) {
    const child = root.children[index];
    const hit = child === undefined ? undefined : nodeAt(child, x, y);

    if (hit !== undefined) {
      return hit;
    }
  }

  return root;
};
