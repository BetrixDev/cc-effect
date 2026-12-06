import { describe, expect, it } from "@effect/vitest";
import { layout, nodeAt, wrap } from "./Layout.ts";
import { el, txt } from "./test/tree.ts";

describe("Layout", () => {
  it("stacks a column's children and stretches them across it", () => {
    const first = el("text", {}, txt("Hello"));
    const second = el("text", {}, txt("World"));
    const root = el("root", {}, first, second);

    layout(root, 20, 5);

    expect(first.rect).toStrictEqual({ x: 1, y: 1, width: 20, height: 1 });
    expect(second.rect).toStrictEqual({ x: 1, y: 2, width: 20, height: 1 });
  });

  it("shares a row's free space between `fill` children", () => {
    const left = el("text", {}, txt("ab"));
    const middle = el("box", { width: "fill" });
    const right = el("text", {}, txt("cd"));
    const row = el("box", { direction: "row" }, left, middle, right);

    layout(el("root", {}, row), 10, 3);

    expect([left.rect.x, middle.rect.x, middle.rect.width, right.rect.x]).toStrictEqual([1, 3, 6, 9]);
  });

  it("applies padding, gap and justify", () => {
    const a = el("text", {}, txt("a"));
    const b = el("text", {}, txt("b"));
    const box = el("box", { padding: 1, gap: 1, justify: "center", height: 9 }, a, b);

    layout(el("root", {}, box), 10, 9);

    expect([a.rect.x, a.rect.y, b.rect.y]).toStrictEqual([2, 4, 6]);
  });

  it("sizes a button to its text plus a cell each side, and aligns across", () => {
    const button = el("button", {}, txt("OK"));
    const column = el("box", { align: "center" }, button);

    layout(el("root", {}, column), 10, 3);

    expect(button.rect).toStrictEqual({ x: 4, y: 1, width: 4, height: 1 });
  });

  it("word-wraps text, breaking words longer than the line", () => {
    expect(wrap("hello world foo", 7)).toStrictEqual(["hello", "world", "foo"]);
    expect(wrap("abcdefgh", 3)).toStrictEqual(["abc", "def", "gh"]);
    expect(wrap("  indented  twice", 20)).toStrictEqual(["  indented  twice"]);
    expect(wrap("one\ntwo", 10)).toStrictEqual(["one", "two"]);
  });

  it("finds the innermost node at a cell", () => {
    const label = txt("Go");
    const button = el("button", {}, label);
    const root = el("root", {}, el("box", { padding: 1 }, button));

    layout(root, 10, 5);

    expect(nodeAt(root, 3, 2)).toBe(label);
    expect(nodeAt(root, 2, 2)).toBe(button);
    expect(nodeAt(root, 11, 1)).toBeUndefined();
  });
});
