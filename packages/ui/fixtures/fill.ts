import { layout } from "../src/Layout.ts";
import type { Rect } from "../src/Layout.ts";
import { el, txt } from "../src/test/tree.ts";

const board = el("box", { padding: [1, 1] }, el("text", { width: 10 }, txt("board")));
const panel = el("box", { width: "fill" }, el("text", {}, txt("panel")));

layout(el("root", {}, el("box", { direction: "row" }, board, panel)), 52, 19);

const show = (name: string, { x, y, width, height }: Rect) => print(`${name} ${x} ${y} ${width} ${height}`);

show("board", board.rect);

show("panel", panel.rect);

print("laid out");
