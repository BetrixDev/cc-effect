import { Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type { Fuel } from "../internal/abilities.ts";
import { core } from "../internal/automata.ts";
import type { ApFailure } from "../internal/call.ts";
import type { Creature } from "../types/entities.ts";
import type { Side } from "../types/common.ts";
import type { AutomataConfiguration, GroundItem, Interaction, LookedBlock } from "./results.ts";

/**
 * Where an automata core aims, in degrees turned from the way the turtle faces: `yaw` to the
 * side, `pitch` up or down. Both default to 0, straight ahead.
 */
export interface Aim {
  readonly yaw?: number | undefined;
  readonly pitch?: number | undefined;
}

/** `Aim`, and whether the core's fake player sneaks while it acts. */
export interface HandOptions extends Aim {
  readonly sneak?: boolean | undefined;
}

/**
 * How `place` puts down the block in the selected slot. Needs a Compass on the turtle's other
 * side (`ApError COMPASS_NOT_EQUIPPED` otherwise).
 */
export interface PlaceOptions {
  /** Offsets from the turtle along the world's axes (not the turtle's), each 0 by default. */
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly z?: number | undefined;
  /** The side the block hangs on; the turtle's facing by default. */
  readonly anchor?: Side | undefined;
  /** The way the block faces; `anchor` by default. */
  readonly front?: Side | undefined;
  /** The way the block's top faces; up by default. */
  readonly top?: Side | undefined;
  /** For a sign: its front text, lines split on `\n`; `&` codes become formatting. */
  readonly text?: string | undefined;
  /** For a sign: its back text. */
  readonly backText?: string | undefined;
}

/** Milliseconds until each of an automata core's rate-limited operations may run again (0: now). */
export interface AutomataCooldowns {
  readonly dig: Effect.Effect<number, ApFailure>;
  readonly useOnBlock: Effect.Effect<number, ApFailure>;
  readonly suck: Effect.Effect<number, ApFailure>;
  readonly place: Effect.Effect<number, ApFailure>;
}

/**
 * An automata core on a turtle (`weak_automata`, `end_automata`, `husbandry_automata`, or an
 * overpowered one): a fake player that looks, digs, uses and places, and picks items up. Its
 * bigger operations burn the turtle's fuel and have cooldowns (`ApCooldown`). An overpowered core
 * keeps its tool's durability, but may break each time it acts.
 */
export interface Automata {
  readonly name: string;
  /** The block in front of the turtle, within reach; `None` if there is none. */
  readonly lookAtBlock: (aim?: Aim) => Effect.Effect<Option.Option<LookedBlock>, ApFailure>;
  /** The entity in front of the turtle, within reach; `None` if there is none. */
  readonly lookAtEntity: (aim?: Aim) => Effect.Effect<Option.Option<Creature>, ApFailure>;
  /** Breaks the block in front with the tool in the turtle's selected slot. */
  readonly dig: (options?: HandOptions) => Effect.Effect<void, ApFailure>;
  /** Right-clicks the block in front with the item in the turtle's selected slot. */
  readonly useOnBlock: (options?: HandOptions) => Effect.Effect<Interaction, ApFailure>;
  /** Places the selected slot's block exactly: offset, facing, sign text. Needs a Compass. */
  readonly place: (options?: PlaceOptions) => Effect.Effect<void, ApFailure>;
  /** Items on the ground within the core's interaction radius. */
  readonly scanItems: Effect.Effect<ReadonlyArray<GroundItem>, Peripheral.PeripheralFailure>;
  /** Picks up to `count` (default: all) items off the ground into the turtle. */
  readonly collect: (count?: number) => Effect.Effect<void, ApFailure>;
  /** Picks up to `count` (default: all) items named `name`, e.g. `minecraft:wheat`. */
  readonly collectItem: (name: string, count?: number) => Effect.Effect<void, ApFailure>;
  /**
   * Turns FE in the selected slot's item (a battery) into turtle fuel: up to `fuel`, or all of it.
   * The fuel received; `None` if the item holds no energy.
   */
  readonly charge: (fuel?: number) => Effect.Effect<Option.Option<number>, ApFailure>;
  readonly configuration: Effect.Effect<AutomataConfiguration, Peripheral.PeripheralFailure>;
  /** The turtle's own fuel, and how fast the core burns it. */
  readonly fuel: Fuel;
  readonly cooldowns: AutomataCooldowns;
}

export const Automata = Peripheral.kind(
  [
    "weak_automata",
    "end_automata",
    "husbandry_automata",
    "overpowered_weak_automata",
    "overpowered_end_automata",
    "overpowered_husbandry_automata",
    "weakAutomata",
    "endAutomata",
    "husbandryAutomata",
    "overpoweredWeakAutomata",
    "overpoweredEndAutomata",
    "overpoweredHusbandryAutomata",
  ],
  core,
);
