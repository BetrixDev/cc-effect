import type * as Effect from "effect/Effect";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** A dye colour, as Minecraft names them; Create also takes `grey`. */
export type DyeColor =
  | "white"
  | "orange"
  | "magenta"
  | "light_blue"
  | "yellow"
  | "lime"
  | "pink"
  | "gray"
  | "grey"
  | "light_gray"
  | "cyan"
  | "purple"
  | "blue"
  | "brown"
  | "green"
  | "red"
  | "black";

/**
 * A Nixie Tube's light when it shows a signal instead of text. Fields left out keep their value.
 * Turning every colour to 0 turns it off.
 */
export interface TubeSignal {
  /** 0 to 255. */
  readonly r?: number | undefined;
  readonly g?: number | undefined;
  readonly b?: number | undefined;
  /** 1 to 4. */
  readonly glowWidth?: number | undefined;
  readonly glowHeight?: number | undefined;
  /** In ticks, 0 to 255; 0 never blinks. */
  readonly blinkPeriod?: number | undefined;
  /** Ticks of each period it is off, 0 to 255. */
  readonly blinkOffTime?: number | undefined;
}

/**
 * A Nixie Tube (`Create_NixieTube`), and the row of tubes it is in. A computer attached to it takes
 * the row over: it goes blank, and back to its redstone display when the last computer detaches.
 */
export interface NixieTube {
  readonly name: string;
  /** Shows `text` along the row, two characters a tube, optionally recoloured. */
  readonly setText: (text: string, colour?: DyeColor) => Effect.Effect<void, CreateFailure>;
  readonly setColour: (colour: DyeColor) => Effect.Effect<void, CreateFailure>;
  /** Lights the tube's two halves as signals, like a train signal, instead of text. */
  readonly setSignal: (first?: TubeSignal, second?: TubeSignal) => Effect.Effect<void, CreateFailure>;
}

const limits: ReadonlyArray<readonly [keyof TubeSignal, number, number]> = [
  ["r", 0, 255],
  ["g", 0, 255],
  ["b", 0, 255],
  ["glowWidth", 1, 4],
  ["glowHeight", 1, 4],
  ["blinkPeriod", 0, 255],
  ["blinkOffTime", 0, 255],
];

const outOfRange = (signal: TubeSignal | undefined) =>
  limits.find(([key, min, max]) => {
    const value = signal?.[key];

    return value !== undefined && (Math.floor(value) !== value || value < min || value > max);
  });

const setSignal = (device: CreateDevice) => (first?: TubeSignal, second?: TubeSignal) => {
  const bad = outOfRange(first) ?? outOfRange(second);

  if (bad !== undefined) {
    const [key, min, max] = bad;

    return device.invalid("setSignal", `${key} must be a whole number from ${min} to ${max}`);
  }

  const args: Array<unknown> = [];

  args[0] = first;

  args[1] = second;

  return device.spread("setSignal", 2, args);
};

export const NixieTube = createKind("Create_NixieTube", (device): NixieTube => ({
  name: device.name,
  setText: (text, colour) =>
    colour === undefined ? device.run("setText", text) : device.run("setText", text, colour),
  setColour: (colour) => device.run("setTextColour", colour),
  setSignal: setSignal(device),
}));
