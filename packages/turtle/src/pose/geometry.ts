import type { Gps } from "@cc-effect/cc";
import * as Option from "effect/Option";
import type { Move } from "../types.ts";
import type { Facing, Location } from "./types.ts";

const FACINGS: ReadonlyArray<Facing> = ["north", "east", "south", "west"];

const AHEAD = {
  north: { x: 0, y: 0, z: -1 },
  east: { x: 1, y: 0, z: 0 },
  south: { x: 0, y: 0, z: 1 },
  west: { x: -1, y: 0, z: 0 },
} as const satisfies Readonly<Record<Facing, Gps.Position>>;

/** `facing` turned right `quarters` times (left for negative). */
export const turned = (facing: Facing, quarters: number): Facing =>
  FACINGS[(((FACINGS.indexOf(facing) + quarters) % 4) + 4) % 4] ?? facing;

/** The position one step from `location`. */
export const stepped = ({ position, facing }: Location, move: Move): Gps.Position => {
  const { x, y, z } = position;
  const ahead = AHEAD[facing];

  switch (move) {
    case "up":
      return { x, y: y + 1, z };
    case "down":
      return { x, y: y - 1, z };
    case "back":
      return { x: x - ahead.x, y, z: z - ahead.z };
    default:
      return { x: x + ahead.x, y, z: z + ahead.z };
  }
};

/** Quarter turns right from `from` to `to`: 0 to 3. */
export const turnsBetween = (from: Facing, to: Facing) =>
  (FACINGS.indexOf(to) - FACINGS.indexOf(from) + 4) % 4;

/** The facing a one-block horizontal step `from` → `to` went in. */
export const facingOf = (from: Gps.Position, to: Gps.Position): Option.Option<Facing> =>
  Option.fromUndefinedOr(
    FACINGS.find((facing) => {
      const ahead = AHEAD[facing];

      return to.x - from.x === ahead.x && to.y === from.y && to.z - from.z === ahead.z;
    }),
  );

/** The facing that steps along an axis, for x and z. */
export const facingAlong = (axis: "x" | "z", sign: number): Facing => {
  if (axis === "x") {
    return sign > 0 ? "east" : "west";
  }

  return sign > 0 ? "south" : "north";
};
