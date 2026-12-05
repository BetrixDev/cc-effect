import { describe, expect, it } from "@effect/vitest";
import { changedRows, render } from "./Cells.ts";
import { layout } from "./Layout.ts";
import { el, txt } from "./test/tree.ts";

const draw = (root: ReturnType<typeof el>, width: number, height: number) => {
  layout(root, width, height);

  return render(root, width, height);
};

describe("Cells", () => {
  it("paints text with inherited colours on its container's background", () => {
    const rows = draw(
      el("root", {}, el("box", { bg: "blue", fg: "yellow" }, el("text", {}, txt("Hi")))),
      4,
      1,
    );

    expect(rows).toStrictEqual([{ text: "Hi  ", fg: "4400", bg: "bbbb" }]);
  });

  it("paints a button grey with its label inset, and aligns text", () => {
    const rows = draw(
      el(
        "root",
        { align: "start" },
        el("button", {}, txt("OK")),
        el("text", { textAlign: "right", width: 5 }, txt("ab")),
      ),
      5,
      2,
    );

    expect(rows.map((row) => [row.text, row.bg])).toStrictEqual([
      [" OK  ", "7777f"],
      ["   ab", "fffff"],
    ]);
  });

  it("fills a meter's share of its width", () => {
    const rows = draw(el("root", {}, el("meter", { value: 0.5, width: 4, fg: "red" })), 4, 1);

    expect(rows[0]?.bg).toBe("ee77");
  });

  it("reports only the rows that changed", () => {
    const before = draw(el("root", {}, el("text", {}, txt("a")), el("text", {}, txt("b"))), 3, 2);
    const after = draw(el("root", {}, el("text", {}, txt("a")), el("text", {}, txt("c"))), 3, 2);

    expect(changedRows(before, after)).toStrictEqual([1]);
    expect(changedRows(after, after)).toStrictEqual([]);
    expect(changedRows(undefined, after)).toStrictEqual([0, 1]);
  });
});
