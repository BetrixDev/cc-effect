export type { Fuel } from "../internal/abilities.ts";

/**
 * A side of an AP block: relative to the way it faces (`front`, `left`, ...) or a world direction
 * (`north`, `up`, ...).
 */
export type Side =
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "front"
  | "back"
  | "north"
  | "south"
  | "east"
  | "west"
  | "up"
  | "down";

/** A block position. Whether it is absolute or relative depends on the method. */
export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Item, fluid or Mekanism chemical. */
export type ResourceType = "item" | "fluid" | "chemical";

/** An NBT value as a Lua value: compounds are tables, lists are lists. */
export type NbtValue = string | number | boolean | ReadonlyArray<NbtValue> | NbtCompound;

/** An NBT compound: a table of NBT values. */
export interface NbtCompound {
  readonly [key: string]: NbtValue;
}
