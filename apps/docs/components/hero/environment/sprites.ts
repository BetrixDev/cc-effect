import { draw, rgb } from "../pixels";
import type { Palette } from "../pixels";

type Rows = ReadonlyArray<string>;

const PLANT = {
  "1": rgb("#2c4a1d"),
  "2": rgb("#3a5f25"),
  "3": rgb("#47722c"),
  "4": rgb("#558634"),
  "5": rgb("#67993f"),
  b: rgb("#3f5fd0"),
  B: rgb("#6f8ff0"),
  y: rgb("#f0cc34"),
  Y: rgb("#c99b16"),
  w: rgb("#fff2a8"),
} satisfies Palette;

const shortGrass: Rows = [
  "................",
  "................",
  "................",
  "................",
  "..........4.....",
  ".....4....4.....",
  ".....4...44..4..",
  "..4..4...4...4..",
  "..4.44..34..43..",
  "..43.4..3.3.3...",
  "...3.3.33.3.3...",
  "...33.3.3.33..4.",
  "4...3.3.3..3.33.",
  ".3..3.3.3.33.3..",
  ".33.2.2.2.2.22..",
  "..2222212122121.",
];

const cornflower: Rows = [
  "................",
  "................",
  "................",
  "................",
  ".......B........",
  "......BbB.......",
  ".....BbBbB......",
  "......BbB.......",
  ".......3........",
  ".......3........",
  "....4..3..4.....",
  ".....4.3.43.....",
  "......33.3......",
  ".......33.......",
  ".......3........",
  ".......2........",
];

const dandelion: Rows = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "......yyy.......",
  ".....ywyyY......",
  ".....yyyYY......",
  "......YYY.......",
  ".......3........",
  ".......3..4.....",
  "...4...3.43.....",
  "....3..333......",
  ".....333........",
  ".......3........",
  ".......2........",
];

const DUST = { r: rgb("#4a0d08"), R: rgb("#8c1d10"), Q: rgb("#d2321b") } satisfies Palette;

const redstoneDust: Rows = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "..r.......r.....",
  ".r.rr.r..r.rr.r.",
  "RRQRRQRRQRRQRRQR",
  "RQRRQRRQRRQRRQRR",
  "r.r..rr.r.r..r.r",
  "......r.....r...",
  "................",
  "................",
  "................",
  "................",
  "................",
];

const LANTERN = {
  k: rgb("#25262c"),
  i: rgb("#3c3e46"),
  j: rgb("#53565f"),
  f: rgb("#f4a03c"),
  g: rgb("#d4762a"),
  y: rgb("#ffe39a"),
  o: rgb("#000000"),
} satisfies Palette;

const lanternSide: Rows = ["jijiji", "kffffk", "kfyyfk", "kfyyfk", "kgffgk", "kggggk", "jijiji"];

const lanternGlow: Rows = lanternSide.map((row) => row.replaceAll(/[kij]/g, "o"));

const lanternLid: Rows = ["jiiiij", "ikkkki", "ikooki", "ikooki", "ikkkki", "jiiiij"];

const STICK = {
  a: rgb("#3e2a14"),
  b: rgb("#5e4021"),
  c: rgb("#7a5630"),
  r: rgb("#ff4a2a"),
  R: rgb("#b8240f"),
} satisfies Palette;

/** Transparent sprites stood on or laid over blocks. */
export const decalCanvases = () => ({
  shortGrass: draw(shortGrass, PLANT, 15, 0),
  cornflower: draw(cornflower, PLANT, 16, 0),
  dandelion: draw(dandelion, PLANT, 17, 0),
  dust: draw(redstoneDust, DUST, 18, 0),
});

/** A lantern's side, the glowing part of its side, and its lid; a redstone torch's stick and flame. */
export const fixtureCanvases = () => ({
  lanternSide: draw(lanternSide, LANTERN, 19, 0),
  lanternGlow: draw(lanternGlow, LANTERN, 20, 0),
  lanternLid: draw(lanternLid, LANTERN, 21, 0),
  torchStick: draw(["bc", "cb", "bc", "cb", "bc", "cb", "ab", "ba"], STICK, 22, 0),
  torchFlame: draw(["rR", "Rr"], STICK, 23, 0),
});
