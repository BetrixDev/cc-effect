import type { Lua } from "@cc-effect/cc";
import type { ItemStack } from "../types/stacks.ts";

/** Minecraft's result of a right-click: `consumed` when it did something. */
export interface Interaction {
  readonly consumed: boolean;
  readonly result:
    | "SUCCESS"
    | "SUCCESS_NO_ITEM_USED"
    | "CONSUME"
    | "CONSUME_PARTIAL"
    | "PASS"
    | "FAIL"
    | (string & {});
}

/** The block an automata core looks at. */
export interface LookedBlock {
  /** Registry name, e.g. `minecraft:stone`. */
  readonly name: string;
  /** Tags, as `<registry>/<tag>`. */
  readonly tags: ReadonlyArray<string>;
  readonly raw: Lua.LuaRecord;
}

/** An item lying on the ground near the turtle. */
export interface GroundItem extends ItemStack {
  /** The item entity's id in this world session. */
  readonly entityId: number;
}

/** How a rate-limited operation is configured on this server. */
export interface OperationSettings {
  /** Milliseconds between two runs, at fuel consumption rate 1. */
  readonly baseCooldown: number;
  /** Fuel per run, at fuel consumption rate 1, before any distance factor. */
  readonly baseCost: number;
}

/** An automata core's settings on this server. */
export interface AutomataConfiguration {
  /** How far, in blocks, the core reaches for items and animals. */
  readonly interactionRadius: number;
  /** The highest rate `fuel.setConsumptionRate` accepts. */
  readonly maxFuelConsumptionRate: number;
  /** By AP's operation name: `dig`, `useOnBlock`, `suck`, `accurePlace`, `warp`, ... */
  readonly operations: ReadonlyMap<string, OperationSettings>;
  readonly raw: Lua.LuaRecord;
}
