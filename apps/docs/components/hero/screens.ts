import * as THREE from "three";
import { context2d } from "./pixels";

/** CC: Tweaked's default terminal palette. */
export const CC = {
  white: "#f0f0f0",
  orange: "#f2b233",
  yellow: "#dede6c",
  lime: "#7fcc19",
  lightBlue: "#99b2f2",
  grey: "#4c4c4c",
  lightGrey: "#999999",
  red: "#cc4c4c",
  green: "#57a64e",
  blue: "#3366cc",
  black: "#111111",
} as const;

const FONT = `ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace`;

const makeTexture = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  return texture;
};

export type Seg = { readonly text: string; readonly color?: string };

export type TermLine = ReadonlyArray<Seg>;

const toLine = (line: TermLine | string, color?: string): TermLine =>
  typeof line === "string" ? [{ text: line, color }] : line;

/** A CC computer terminal drawn to a canvas. Wraps like CC; redraws only when content or cursor changes. */
export class Terminal {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  /** Characters per row, so programs can lay text out like on a real terminal. */
  readonly cols: number;
  private lines: Array<TermLine> = [];
  private cursorOn = true;
  private readonly rows = 11;
  private readonly pad = 22;
  private readonly lh: number;
  private readonly font: string;

  constructor() {
    this.canvas.width = 512;
    this.canvas.height = 384;

    this.texture = makeTexture(this.canvas);
    this.lh = (this.canvas.height - 36) / this.rows;
    this.font = `${Math.round(this.lh * 0.82)}px ${FONT}`;

    const ctx = context2d(this.canvas);

    ctx.font = this.font;

    this.cols = Math.floor((this.canvas.width - this.pad * 2) / ctx.measureText("M").width);

    this.draw();
  }

  clear() {
    this.lines = [];

    this.draw();
  }

  print(line: TermLine | string, color?: string) {
    this.lines.push(...this.wrap(toLine(line, color)));

    if (this.lines.length > this.rows) {
      this.lines.splice(0, this.lines.length - this.rows);
    }

    this.draw();
  }

  set(lines: ReadonlyArray<TermLine | string>) {
    this.lines = lines.flatMap((l) => this.wrap(toLine(l))).slice(-this.rows);

    this.draw();
  }

  blink() {
    this.cursorOn = !this.cursorOn;

    this.draw();
  }

  private wrap(line: TermLine): Array<TermLine> {
    const rows: Array<Array<Seg>> = [];
    let row: Array<Seg> = [];
    let used = 0;

    for (const seg of line) {
      let text = seg.text;

      while (text.length > 0) {
        if (used === this.cols) {
          rows.push(row);

          row = [];

          used = 0;
        }

        const take = text.slice(0, this.cols - used);

        row.push({ text: take, color: seg.color });

        used += take.length;

        text = text.slice(take.length);
      }
    }

    rows.push(row);

    return rows;
  }

  private draw() {
    const ctx = context2d(this.canvas);
    const { width, height } = this.canvas;
    const { lh, pad } = this;

    ctx.fillStyle = "#0f1012";

    ctx.fillRect(0, 0, width, height);

    ctx.font = this.font;
    ctx.textBaseline = "top";

    let x = pad;
    let y = 18;

    for (const line of this.lines) {
      x = pad;

      for (const seg of line) {
        ctx.fillStyle = seg.color ?? CC.white;

        ctx.fillText(seg.text, x, y);

        x += ctx.measureText(seg.text).width;
      }

      y += lh;
    }

    if (this.cursorOn) {
      ctx.fillStyle = CC.white;

      const cy = this.lines.length === 0 ? 18 : y - lh;
      const cx = this.lines.length === 0 ? pad : x;

      ctx.fillRect(cx + 2, cy + lh * 0.72, lh * 0.45, lh * 0.1);
    }

    this.texture.needsUpdate = true;
  }
}

export type DashState = {
  uptime: number;
  storage: number;
  generator: boolean;
  /** Touch ripple progress, 0..1; negative when there is no touch. */
  touch: number;
};

/** The `examples/dashboard` UI, drawn to a canvas on a character grid like a CC monitor. */
export class Dashboard {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private readonly cols = 28;
  private readonly rows = 9;

  constructor() {
    this.canvas.width = 1008;
    this.canvas.height = 640;

    this.texture = makeTexture(this.canvas);
  }

  draw(s: DashState) {
    const ctx = context2d(this.canvas);
    const { width, height } = this.canvas;
    const cw = width / this.cols;
    const rh = height / this.rows;

    const cell = (col: number, row: number, cols: number, bg: string) => {
      ctx.fillStyle = bg;

      ctx.fillRect(col * cw, row * rh, cols * cw, rh);
    };

    const text = (str: string, col: number, row: number, fg: string = CC.white) => {
      ctx.fillStyle = fg;

      ctx.fillText(str, col * cw, row * rh + rh * 0.5);
    };

    ctx.fillStyle = CC.black;

    ctx.fillRect(0, 0, width, height);

    ctx.font = `${Math.round(rh * 0.62)}px ${FONT}`;
    ctx.textBaseline = "middle";

    const clock = `up ${Math.floor(s.uptime / 60)}:${String(s.uptime % 60).padStart(2, "0")}`;

    cell(0, 0, this.cols, CC.blue);

    text("BASE STATUS", 1, 0);

    text(clock, this.cols - 1 - clock.length, 0);

    const meterCol = 10;
    const meterCols = 13;

    text("Storage", 1, 2);

    cell(meterCol, 2, meterCols, CC.grey);

    ctx.fillStyle = s.storage < 20 ? CC.red : CC.lime;

    ctx.fillRect(meterCol * cw, 2 * rh + rh * 0.12, meterCols * cw * (s.storage / 100), rh * 0.76);

    const pct = `${Math.round(s.storage)}%`;

    text(pct, this.cols - 1 - pct.length, 2);

    text("Gen", 1, 4);

    text(s.generator ? "running" : "stopped", meterCol, 4, s.generator ? CC.lime : CC.red);

    const toggle = s.generator ? " Stop " : " Start ";

    cell(1, 6, toggle.length, s.generator ? CC.red : CC.green);

    text(toggle, 1, 6);

    const resetCol = 1 + toggle.length + 1;

    cell(resetCol, 6, 7, CC.lightGrey);

    text(" Reset ", resetCol, 6, CC.black);

    if (s.touch >= 0) {
      const cx = (1 + toggle.length / 2) * cw;
      const cy = 6.5 * rh;
      const size = rh * (0.6 + s.touch * 1.6);

      ctx.strokeStyle = `rgba(240,240,240,${1 - s.touch})`;
      ctx.lineWidth = rh * 0.12;

      ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
    }

    this.texture.needsUpdate = true;
  }
}
