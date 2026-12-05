type Rgb = readonly [number, number, number];

/** Colours for the characters of a pixel map. */
export type Palette = Partial<Record<string, Rgb>>;

/** Face canvases in three.js BoxGeometry material order: +x, -x, +y, -y, +z (front), -z. */
export type BoxCanvases = readonly [
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
  HTMLCanvasElement,
];

/** Parse a `#rrggbb` colour. */
export const rgb = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];

/** A canvas's 2D context; every browser this site supports has one. */
export const context2d = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext("2d");

  if (ctx === null) {
    throw new Error("2D canvas is not supported");
  }

  return ctx;
};

const mulberry32 = (seed: number) => {
  let state = seed;

  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);

    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const FLAT = new Set(["S", "G"]);

const clamp = (c: number) => Math.round(Math.min(255, Math.max(0, c)));

/**
 * Paint a pixel map (one string per row, one character per pixel) onto a canvas, with a little
 * seeded grain so faces don't look flat. Screens (`S`) and lights (`G`) are drawn without grain.
 *
 * Every texture on the site is an original design: the licences on Mojang's and CC: Tweaked's
 * art don't allow using it on a website.
 */
export const draw = (rows: ReadonlyArray<string>, palette: Palette, seed: number, grain = 0.05) => {
  const rand = mulberry32(seed);
  const canvas = document.createElement("canvas");

  canvas.width = rows[0]?.length ?? 0;
  canvas.height = rows.length;

  const ctx = context2d(canvas);

  rows.forEach((row, y) => {
    if (row.length !== canvas.width) {
      throw new Error(`texture row ${y} is ${row.length} wide`);
    }

    row.split("").forEach((ch, x) => {
      const base = palette[ch];

      if (base === undefined) {
        throw new Error(`no colour for "${ch}"`);
      }

      const f = FLAT.has(ch) ? 1 : 1 + (rand() - 0.5) * grain * 2;

      ctx.fillStyle = `rgb(${clamp(base[0] * f)} ${clamp(base[1] * f)} ${clamp(base[2] * f)})`;

      ctx.fillRect(x, y, 1, 1);
    });
  });

  return canvas;
};

/** Overwrite part of a row of a pixel map: `stamp(rows, y, x, "DDDD")`. */
export const stamp = (rows: Array<string>, y: number, x: number, text: string) => {
  const row = rows[y] ?? "";

  rows[y] = row.slice(0, x) + text + row.slice(x + text.length);

  return rows;
};
