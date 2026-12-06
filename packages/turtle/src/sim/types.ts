import type { Gps } from "@cc-effect/cc";
import type { Facing } from "../pose/types.ts";

type Position = Gps.Position;

/** A stack of items in the simulated world. */
export interface SimItem {
  readonly name: string;
  readonly count: number;
  readonly nbt?: string | undefined;
}

/** A block in the simulated world. */
export interface SimBlock {
  readonly name: string;
  readonly state?: Readonly<Record<string, string | number | boolean>> | undefined;
  readonly tags?: ReadonlyArray<string> | undefined;
  /** What digging it gives: one of the block if not given. */
  readonly drops?: ReadonlyArray<SimItem> | undefined;
  /** Bedrock and the like. */
  readonly unbreakable?: boolean | undefined;
  /** A container: drop into it and suck from it. Slots count from 1. */
  readonly inventory?:
    | {
        readonly size: number;
        readonly items?: ReadonlyArray<SimItem & { readonly slot: number }> | undefined;
      }
    | undefined;
}

/** What the simulation knows about an item beyond its name. */
export interface SimItemInfo {
  readonly displayName?: string | undefined;
  readonly maxCount?: number | undefined;
  readonly tags?: ReadonlyArray<string> | undefined;
  /** Fuel per item. */
  readonly fuel?: number | undefined;
  /** A tool digs and attacks; a peripheral can only be equipped. */
  readonly upgrade?: "tool" | "peripheral" | undefined;
}

/** A shapeless recipe: `crafts` uses up `ingredients` (counts by item id) and makes `result`. */
export interface SimRecipe {
  readonly ingredients: Readonly<Record<string, number>>;
  readonly result: SimItem;
}

/** The world a simulated turtle starts in. Anything not given is air, empty, or a default. */
export interface SimWorld {
  /** 0, 0, 0 if not given. */
  readonly position?: Position | undefined;
  /** North if not given. */
  readonly facing?: Facing | undefined;
  readonly blocks?: ReadonlyArray<SimBlock & Position> | undefined;
  /** Mobs: they block moves and can be attacked (one hit kills). */
  readonly entities?: ReadonlyArray<Position & { readonly name: string }> | undefined;
  readonly inventory?: ReadonlyArray<SimItem & { readonly slot: number }> | undefined;
  /** 0 if not given. */
  readonly fuel?: number | "unlimited" | undefined;
  /** 20000 if not given. */
  readonly fuelLimit?: number | undefined;
  readonly equipped?: { readonly left?: string | undefined; readonly right?: string | undefined } | undefined;
  /**
   * Items by id, added to the built-in ones: coal and charcoal (80 fuel), coal blocks (800), lava
   * buckets (1000), sticks (5), and tools (any id ending in `_pickaxe`, `_axe`, `_shovel`, `_hoe`
   * or `_sword`).
   */
  readonly items?: Readonly<Record<string, SimItemInfo>> | undefined;
  /** What `craft` can make, with a crafting table equipped. */
  readonly recipes?: ReadonlyArray<SimRecipe> | undefined;
  /** Whether GPS answers the simulated turtle's `locate` (true if not given). */
  readonly gps?: boolean | undefined;
  /** -64 to 319 if not given. */
  readonly height?: { readonly min: number; readonly max: number } | undefined;
}
