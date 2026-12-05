import { draw, stamp } from "./pixels";
import type { BoxCanvases, Palette } from "./pixels";
import { rgb } from "./pixels";

const casing = () => [
  "KKKKKKKKKKKKKKKK",
  "KHHHHHHHHHHHHHLK",
  ...Array.from({ length: 12 }, () => "KHLLLLLLLLLLLLMK"),
  "KLMMMMMMMMMMMMMK",
  "KKKKKKKKKKKKKKKK",
];

const GREY = {
  K: rgb("#34373d"),
  D: rgb("#6c7078"),
  M: rgb("#8f949c"),
  L: rgb("#aeb2b9"),
  H: rgb("#c9ccd2"),
  B: rgb("#4b4f56"),
  S: rgb("#121316"),
  G: rgb("#7fcc19"),
} satisfies Palette;

const BRASS = {
  K: rgb("#4a3812"),
  D: rgb("#876624"),
  M: rgb("#a9843a"),
  L: rgb("#c7a24f"),
  H: rgb("#e0c26e"),
  S: rgb("#121316"),
} satisfies Palette;

/** Where the computer's screen sits on its front face, in pixels (inclusive). */
export const SCREEN_WELL = { x0: 2, y0: 2, x1: 13, y1: 10 } as const;

const computerFront = () => [
  "KKKKKKKKKKKKKKKK",
  "KBBBBBBBBBBBBBBK",
  ...Array.from({ length: 9 }, () => "KBSSSSSSSSSSSSBK"),
  "KBBBBBBBBBBBBBBK",
  "KHLLLLLLLLLLLLMK",
  "KLDKKKKKKDLLGLDK",
  "KMDDDDDDDDDDDDDK",
  "KKKKKKKKKKKKKKKK",
];

const computerSide = () => {
  const rows = casing();

  for (const y of [3, 5, 7]) {
    stamp(rows, y, 3, "DDDDDDDDDD");
  }

  return rows;
};

const computerTop = () => {
  const rows = casing();

  stamp(rows, 2, 2, "D");

  stamp(rows, 2, 13, "D");

  stamp(rows, 13, 2, "D");

  stamp(rows, 13, 13, "D");

  return rows;
};

/** Faces of a computer; its live screen fills {@link SCREEN_WELL}. */
export const computerFaces = (): BoxCanvases => {
  const side = draw(computerSide(), GREY, 3);

  return [
    side,
    side,
    draw(computerTop(), GREY, 1),
    draw(casing(), GREY, 2),
    draw(computerFront(), GREY, 4),
    draw(casing(), GREY, 5),
  ];
};

const driveFront = () => {
  const rows = casing();

  stamp(rows, 4, 3, "KKKKKKKKKK");

  stamp(rows, 5, 3, "KSSSSSSSSK");

  stamp(rows, 6, 3, "KKKKKKKKKK");

  stamp(rows, 9, 9, "DD");

  stamp(rows, 10, 9, "DD");

  stamp(rows, 12, 12, "G");

  return rows;
};

/** Faces of a disk drive. */
export const diskDriveFaces = (): BoxCanvases => {
  const c = draw(casing(), GREY, 21);

  return [c, c, draw(computerTop(), GREY, 22), c, draw(driveFront(), GREY, 23), c];
};

type Edges = { top: boolean; bottom: boolean; left: boolean; right: boolean };

const connectedCasing = (edge: Edges) =>
  Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => {
      if (
        (edge.top && y === 0) ||
        (edge.bottom && y === 15) ||
        (edge.left && x === 0) ||
        (edge.right && x === 15)
      ) {
        return "K";
      }

      if ((edge.top && y === 1) || (edge.left && x === 1)) {
        return "H";
      }

      if ((edge.bottom && y === 14) || (edge.right && x === 14)) {
        return "M";
      }

      return "L";
    }).join(""),
  );

const monitorFront = (edge: Edges) =>
  Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => {
      if (
        (edge.top && y === 0) ||
        (edge.bottom && y === 15) ||
        (edge.left && x === 0) ||
        (edge.right && x === 15)
      ) {
        return "K";
      }

      if ((edge.top && y === 1) || (edge.left && x === 1)) {
        return "H";
      }

      if ((edge.bottom && y === 14) || (edge.right && x === 14)) {
        return "D";
      }

      return "S";
    }).join(""),
  );

/**
 * Faces for the monitor block at column `x` (0..cols-1, left to right) and row `y` (0 = bottom)
 * of a wall one block deep. Every face is connected, so the wall reads as one big monitor.
 */
export const monitorFaces = (x: number, y: number, cols: number, rows: number): BoxCanvases => {
  const first = x === 0;
  const last = x === cols - 1;
  const top = y === rows - 1;
  const bottom = y === 0;
  const seed = 12 + (x * rows + y) * 6;
  const side = draw(connectedCasing({ top, bottom, left: true, right: true }), BRASS, seed);
  const lid = draw(connectedCasing({ top: true, bottom: true, left: first, right: last }), BRASS, seed + 1);
  const front = draw(monitorFront({ top, bottom, left: first, right: last }), BRASS, seed + 2);
  const back = draw(connectedCasing({ top, bottom, left: last, right: first }), BRASS, seed + 3);

  return [side, side, lid, lid, front, back];
};

/** The frame on a monitor wall's outer edge, in blocks: the screen sits inside it. */
export const MONITOR_FRAME = 2 / 16;

const WOOD = {
  K: rgb("#2a1a0b"),
  D: rgb("#5b391a"),
  M: rgb("#855429"),
  L: rgb("#a46c35"),
  H: rgb("#bd8443"),
  I: rgb("#a4a6ad"),
  i: rgb("#5f6168"),
} satisfies Palette;

const plank = (i: number) => "LMMD".charAt(i % 4);
const plankRows = (n: number) => Array.from({ length: n }, (_, i) => `K${plank(i).repeat(12)}K`);

const chestBodySide = () => [
  "KKKKKKKKKKKKKK",
  "KIHHHHHHHHHHIK",
  ...plankRows(6),
  "KILLLLLLLLLLIK",
  "KKKKKKKKKKKKKK",
];

const chestLidSide = () => ["KKKKKKKKKKKKKK", "KIHHHHHHHHHHIK", "KLLLLLLLLLLLLK", "KKKKKKKKKKKKKK"];

const chestLidTop = () => [
  "KKKKKKKKKKKKKK",
  "KIHHHHHHHHHHIK",
  ...plankRows(10),
  "KILLLLLLLLLLIK",
  "KKKKKKKKKKKKKK",
];

const chestFloor = () => ["KKKKKKKKKKKKKK", ...plankRows(12), "KKKKKKKKKKKKKK"];

/** Chest faces at true size: a 14×10×14 body, a 14×4×14 lid, and a latch. */
export const chestFaces = () => {
  const side = draw(chestBodySide(), WOOD, 41, 0.07);
  const lidSide = draw(chestLidSide(), WOOD, 42, 0.07);
  const floor = draw(chestFloor(), WOOD, 43, 0.07);

  const body: BoxCanvases = [side, side, floor, floor, draw(chestBodySide(), WOOD, 44, 0.07), side];

  const lid: BoxCanvases = [
    lidSide,
    lidSide,
    draw(chestLidTop(), WOOD, 45, 0.07),
    floor,
    draw(chestLidSide(), WOOD, 46, 0.07),
    lidSide,
  ];

  return {
    body,
    lid,
    latch: draw(["II", "iI", "II", "ii"], WOOD, 47, 0.04),
  };
};
