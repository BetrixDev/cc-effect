import { draw, rgb } from "../pixels";
import type { BoxCanvases, Palette } from "../pixels";

type Rows = ReadonlyArray<string>;

const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x * 374_761_393 + y * 668_265_263 + seed * 1_013_904_223, 1_274_126_177);

  h ^= h >>> 13;

  h = Math.imul(h, 1_103_515_245);

  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

const grid = (w: number, h: number, pick: (x: number, y: number) => string): Rows =>
  Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => pick(x, y)).join(""));

const overlay = (rows: Rows, cells: ReadonlyArray<readonly [x: number, y: number, ch: string]>) =>
  rows.map((row, y) =>
    row
      .split("")
      .map((ch, x) => cells.find(([cx, cy]) => cx === x && cy === y)?.[2] ?? ch)
      .join(""),
  );

const STONE = {
  a: rgb("#4c4c51"),
  b: rgb("#5e5e63"),
  c: rgb("#6f6f74"),
  d: rgb("#808085"),
  e: rgb("#919197"),
  x: rgb("#1d1d21"),
  y: rgb("#34343a"),
  p: rgb("#dcb595"),
  q: rgb("#a87e62"),
  r: rgb("#7d5844"),
} satisfies Palette;

const stone: Rows = [
  "cccccdddcccbcccc",
  "ccbccddeedccbbcc",
  "cbbccccddccccbcc",
  "cbacccccccdccccc",
  "ccccbbccccddcccb",
  "cddcbacccccccbbc",
  "cdeccccccbcccbac",
  "ccdcccdddbacccdc",
  "cccccdeedccccddc",
  "bbccccddccccccdc",
  "bacccccccbbccccc",
  "cccddccccbacddcc",
  "ccdeedcccccdedcc",
  "cccddcccbcccdccb",
  "cbccccccbbccccba",
  "ccccdcccccccccbc",
];

const nugget = (x: number, y: number, light: string, dark: string) =>
  [
    [x, y, light],
    [x + 1, y, light],
    [x, y + 1, dark],
    [x + 1, y + 1, light],
    [x + 2, y + 1, dark],
    [x + 1, y + 2, dark],
  ] as const;

const coalOre = overlay(stone, [
  ...nugget(2, 2, "y", "x"),
  ...nugget(9, 1, "y", "x"),
  ...nugget(11, 8, "y", "x"),
  ...nugget(3, 10, "y", "x"),
  ...nugget(7, 12, "y", "x"),
]);

const ironOre = overlay(stone, [
  ...nugget(3, 3, "p", "q"),
  ...nugget(10, 2, "p", "r"),
  ...nugget(6, 8, "p", "q"),
  ...nugget(11, 11, "p", "r"),
  ...nugget(2, 12, "q", "r"),
]);

const EARTH = {
  a: rgb("#3a2719"),
  b: rgb("#4a3221"),
  c: rgb("#5b3e29"),
  d: rgb("#6d4c33"),
  e: rgb("#825d3e"),
  "1": rgb("#2c4a1d"),
  "2": rgb("#3a5f25"),
  "3": rgb("#47722c"),
  "4": rgb("#558634"),
  "5": rgb("#67993f"),
} satisfies Palette;

const dirt: Rows = [
  "cccdcccbccdcccbc",
  "cbccceacccccbccc",
  "ccccdcccbcccdccc",
  "dccbccccccccecbc",
  "ccccccdccbccaccc",
  "cbcecccccccdcccd",
  "ccacccbccecccbcc",
  "cdcccccccaccccbc",
  "ccccbcdccbcecccc",
  "ecccccccccacccdc",
  "acccdccbcccdcbcc",
  "cbccccccecccccce",
  "ccccecccacbccccc",
  "cdccacccbcccdcbc",
  "cccbcdcccceccccc",
  "cbccccdcbcaccdcc",
];

const grassTop: Rows = [
  "3343323343332433",
  "3233453323342333",
  "3432332332453323",
  "2335433433323332",
  "3332343233433534",
  "4323323453233232",
  "3343312332332343",
  "3233543323453233",
  "2332333433323313",
  "3453233233343453",
  "3323432345332332",
  "4332313232333323",
  "3233453343234333",
  "3343323233453343",
  "5332343313323234",
  "3433233453343233",
];

const grassSide: Rows = [
  "3343323343332433",
  "3233453323342333",
  "2432332232453323",
  "c23353c2333233c2",
  "dc233cc2c32cc2cd",
  "ccc2cbccc2cccccc",
  ...dirt.slice(6),
];

const PLANK = {
  a: rgb("#3d2913"),
  b: rgb("#5e4021"),
  c: rgb("#72502a"),
  d: rgb("#866033"),
  e: rgb("#9a6f3d"),
} satisfies Palette;

const planks: Rows = [
  "eddddeddddadddde",
  "dcccdccccdadccbd",
  "cccbcccbcccacccc",
  "aaaaaaaaaaaaaaaa",
  "dddedddadddddedd",
  "ccdcccbacccdcccc",
  "cbccccdacccccbcc",
  "aaaaaaaaaaaaaaaa",
  "deddddddddeddadd",
  "ccccbccccccccadc",
  "cdccccccbcccdacc",
  "aaaaaaaaaaaaaaaa",
  "ddadddddeddddddd",
  "dcaccbccccccdccc",
  "ccacccccccbccccb",
  "aaaaaaaaaaaaaaaa",
];

const BRICK = {
  m: rgb("#3c3c40"),
  s: rgb("#56565b"),
  b: rgb("#6a6a6f"),
  c: rgb("#757579"),
  h: rgb("#89898e"),
  k: rgb("#47474c"),
} satisfies Palette;

const CRACK = new Set(["5,3", "6,4", "6,5", "7,5", "12,10", "13,11"]);

const stoneBricks = grid(16, 16, (x, y) => {
  const shift = y >= 8 ? 8 : 0;
  const bx = (x + shift) % 16;
  const ty = y % 8;

  if (ty === 7 || bx === 15) {
    return "m";
  }

  if (ty === 0 || bx === 0) {
    return "h";
  }

  if (ty === 6 || bx === 14) {
    return "s";
  }

  if (CRACK.has(`${x},${y}`)) {
    return "k";
  }

  return hash(x, y, 3) < 0.2 ? "c" : hash(x, y, 4) < 0.06 ? "s" : "b";
});

const SMOOTH = {
  o: rgb("#59595e"),
  s: rgb("#8a8a8f"),
  b: rgb("#9d9da2"),
  h: rgb("#b0b0b5"),
} satisfies Palette;

const smoothStone = grid(16, 16, (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) {
    return "o";
  }

  if (x === 1 || y === 1) {
    return "h";
  }

  if (x === 14 || y === 14) {
    return "s";
  }

  return hash(x, y, 9) < 0.06 ? "s" : "b";
});

const DEEPSLATE = {
  g: rgb("#1b1b20"),
  s: rgb("#2a2a31"),
  b: rgb("#35353d"),
  c: rgb("#3e3e47"),
  h: rgb("#4b4b55"),
} satisfies Palette;

const deepslateTiles = grid(16, 16, (x, y) => {
  const tx = x % 4;
  const ty = y % 4;

  if (tx === 3 || ty === 3) {
    return "g";
  }

  if (tx === 0 && ty === 0) {
    return "h";
  }

  if (tx === 2 || ty === 2) {
    return "s";
  }

  return hash(Math.floor(x / 4), Math.floor(y / 4), 5) < 0.4 ? "c" : "b";
});

const COPPER = {
  k: rgb("#5a2c1b"),
  d: rgb("#8a482c"),
  m: rgb("#a85d3b"),
  l: rgb("#bd7049"),
  h: rgb("#d4895e"),
  w: rgb("#e6a47a"),
} satisfies Palette;

const cutCopper = grid(16, 16, (x, y) => {
  const tx = x % 8;
  const ty = y % 8;

  if (tx === 7 || ty === 7) {
    return "k";
  }

  if (tx === 0 && ty === 0) {
    return "w";
  }

  if (tx === 0 || ty === 0) {
    return "h";
  }

  if (tx === 6 || ty === 6) {
    return "d";
  }

  return (tx + ty) % 6 === 2 && tx > 1 && ty > 1 ? "l" : "m";
});

const WOOD = {
  a: rgb("#2a1d10"),
  b: rgb("#3b2a17"),
  c: rgb("#4c3720"),
  d: rgb("#5e4529"),
  w: rgb("#a37b4a"),
  x: rgb("#b48c58"),
  y: rgb("#8e6a3e"),
} satisfies Palette;

const logSide: Rows = [
  "cdbcdcabcdcbdcac",
  "cdbcdcabcdcbdcbc",
  "cdacdcbbcdcadcbc",
  "ccbcdcbacdcbdcbc",
  "cdbcdcbcccdbdcac",
  "cdbccdbcbcdbccbc",
  "cdbcadbcbcdbcdbc",
  "cdbcbdccacdbcdbc",
  "cdacbdcdbcdacdbc",
  "ccbcbdcdbccbcdac",
  "cdbcbdcdbcdbccbc",
  "cdbcadcdacdbcdbc",
  "cdbccdcdbcdbcdbc",
  "cdbcbdccbcdacdbc",
  "ccacbdcdbcdbcdbc",
  "cdbcbdcdacdbccbc",
];

const logTop = grid(16, 16, (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) {
    return "b";
  }

  const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));

  if (d > 6) {
    return "y";
  }

  return Math.round(d) % 2 === 0 ? "w" : "x";
});

const LEAF = {
  a: rgb("#1c3514"),
  b: rgb("#26461b"),
  c: rgb("#315822"),
  d: rgb("#3d6b2a"),
  e: rgb("#4c7f34"),
} satisfies Palette;

const oakLeaves: Rows = [
  "cdcb.cdcbcdc.cbd",
  "dedcbcd.cbdedcbc",
  "cd.cadcbccdcb.cc",
  "bcdcbcde.cbcdcbd",
  ".cbcd.cdcbcd.cdc",
  "cdcbcbcbdcbcbced",
  "dedcb.cdedcb.bcd",
  "cbc.cdcbcdc.cdcb",
  "bcdcbcd.cbcdcbc.",
  "c.cbdedcbc.cdedc",
  "dcbcdcbcdcbcbcdc",
  "cdc.bcbcd.cbcdcb",
  "bcdcbcde.cbc.cbd",
  "c.bcdcd.cbcdcbc.",
  "cdcbcbcbdcbcdedc",
  "dcb.cdc.cdcbcdcb",
];

const all = (face: HTMLCanvasElement): BoxCanvases => [face, face, face, face, face, face];

/** Every terrain block, by name, as box faces (three.js order: +x, -x, +y, -y, +z, -z). */
export const blockFaces = () => {
  const side = draw(grassSide, EARTH, 2, 0);
  const soil = draw(dirt, EARTH, 3, 0);
  const bark = draw(logSide, WOOD, 4, 0);
  const rings = draw(logTop, WOOD, 5, 0);

  return {
    grass: [side, side, draw(grassTop, EARTH, 1, 0), soil, side, side],
    dirt: all(soil),
    stone: all(draw(stone, STONE, 6, 0)),
    coalOre: all(draw(coalOre, STONE, 7, 0)),
    ironOre: all(draw(ironOre, STONE, 8, 0)),
    stoneBricks: all(draw(stoneBricks, BRICK, 9, 0)),
    smoothStone: all(draw(smoothStone, SMOOTH, 10, 0)),
    oakPlanks: all(draw(planks, PLANK, 11, 0)),
    deepslateTiles: all(draw(deepslateTiles, DEEPSLATE, 12, 0)),
    cutCopper: all(draw(cutCopper, COPPER, 13, 0)),
    oakLog: [bark, bark, rings, rings, bark, bark],
    oakLeaves: all(draw(oakLeaves, LEAF, 14, 0)),
  } satisfies Record<string, BoxCanvases>;
};

/** The names of {@link blockFaces}. */
export type BlockKind = keyof ReturnType<typeof blockFaces>;
