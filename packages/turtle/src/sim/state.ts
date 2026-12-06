import type { Gps } from "@cc-effect/cc";
import type { Facing } from "../pose/types.ts";
import type { SimBlock, SimItem, SimItemInfo, SimRecipe, SimWorld } from "./types.ts";

type Position = Gps.Position;

/** An inventory's slots, from 1 to `size`; a `Map` because a Lua list can't hold holes. */
export interface Slots {
  readonly size: number;
  readonly items: Map<number, SimItem>;
}

/** The simulation's mutable state. */
export interface State {
  position: Position;
  facing: Facing;
  selected: number;
  fuel: number | "unlimited";
  readonly fuelLimit: number;
  readonly slots: Slots;
  readonly equipped: Map<"left" | "right", string>;
  readonly blocks: Map<string, SimBlock>;
  readonly containers: Map<string, Slots>;
  readonly entities: Map<string, string>;
  readonly ground: Map<string, Slots>;
  readonly items: Readonly<Record<string, SimItemInfo>>;
  readonly height: { readonly min: number; readonly max: number };
  readonly recipes: ReadonlyArray<SimRecipe>;
}

const BUILT_IN = {
  "minecraft:coal": { fuel: 80 },
  "minecraft:charcoal": { fuel: 80 },
  "minecraft:coal_block": { fuel: 800 },
  "minecraft:lava_bucket": { fuel: 1000, maxCount: 1 },
  "minecraft:stick": { fuel: 5 },
  "minecraft:crafting_table": { upgrade: "peripheral" },
  "computercraft:wireless_modem_normal": { upgrade: "peripheral" },
  "computercraft:wireless_modem_advanced": { upgrade: "peripheral" },
} satisfies Readonly<Record<string, SimItemInfo>>;

export const keyOf = ({ x, y, z }: Position) => `${x},${y},${z}`;

export const slotsOf = (
  size: number,
  items: ReadonlyArray<SimItem & { readonly slot: number }> | undefined,
): Slots => ({
  size,
  items: new Map((items ?? []).map(({ slot, name, count, nbt }) => [slot, { name, count, nbt }])),
});

export const initial = (world: SimWorld): State => {
  const blocks = world.blocks ?? [];
  const equipped = new Map<"left" | "right", string>();

  if (world.equipped?.left !== undefined) {
    equipped.set("left", world.equipped.left);
  }

  if (world.equipped?.right !== undefined) {
    equipped.set("right", world.equipped.right);
  }

  return {
    position: world.position ?? { x: 0, y: 0, z: 0 },
    facing: world.facing ?? "north",
    selected: 1,
    fuel: world.fuel ?? 0,
    fuelLimit: world.fuelLimit ?? 20_000,
    slots: slotsOf(16, world.inventory),
    equipped,
    blocks: new Map(blocks.map((block) => [keyOf(block), block])),
    containers: new Map(
      blocks.flatMap((block) =>
        block.inventory === undefined
          ? []
          : [[keyOf(block), slotsOf(block.inventory.size, block.inventory.items)] as const],
      ),
    ),
    entities: new Map((world.entities ?? []).map((entity) => [keyOf(entity), entity.name])),
    ground: new Map(),
    items: { ...BUILT_IN, ...world.items },
    height: world.height ?? { min: -64, max: 319 },
    recipes: world.recipes ?? [],
  };
};
