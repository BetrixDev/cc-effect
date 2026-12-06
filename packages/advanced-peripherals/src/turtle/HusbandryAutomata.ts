import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import { cooldown } from "../internal/abilities.ts";
import { core, interact, noneOn } from "../internal/automata.ts";
import { attempt, confirm, positional } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import { creature, entity } from "../internal/entity.ts";
import type { Creature, Entity } from "../types/entities.ts";
import type { Aim, Automata, AutomataCooldowns, HandOptions } from "./Automata.ts";
import type { Interaction } from "./results.ts";

/**
 * A Husbandry Automata Core (`husbandry_automata` or `overpowered_husbandry_automata`): works with
 * animals (friendly mobs, not players), and carries one of them around.
 */
export interface HusbandryAutomata extends Automata {
  /** Right-clicks the animal in front with the selected slot's item: shears, buckets, food. */
  readonly useOnAnimal: (options?: HandOptions) => Effect.Effect<Interaction, ApFailure>;
  /** The animal in front; `None` if there is none. */
  readonly inspectAnimal: (options?: HandOptions) => Effect.Effect<Option.Option<Creature>, ApFailure>;
  /** Animals within the core's interaction radius, positioned relative to the turtle. */
  readonly searchAnimals: Effect.Effect<ReadonlyArray<Entity>, Peripheral.PeripheralFailure>;
  /** Picks up the animal in front. The core holds one at a time. */
  readonly capture: (aim?: Aim) => Effect.Effect<void, ApFailure>;
  /** Puts the held animal down in front of the turtle. */
  readonly release: Effect.Effect<void, ApFailure>;
  /** The animal the core holds; `None` if it holds none. */
  readonly captured: Effect.Effect<Option.Option<Creature>, ApFailure>;
  readonly cooldowns: AutomataCooldowns & {
    readonly useOnAnimal: Effect.Effect<number, ApFailure>;
    readonly capture: Effect.Effect<number, ApFailure>;
  };
}

export const HusbandryAutomata = Peripheral.kind(
  [
    "husbandry_automata",
    "overpowered_husbandry_automata",
    "husbandryAutomata",
    "overpoweredHusbandryAutomata",
  ],
  (device): HusbandryAutomata => {
    const base = core(device);

    return {
      ...base,
      useOnAnimal: (options) => interact(device, "useOnAnimal", ...positional(options)),
      inspectAnimal: (options) =>
        noneOn("Nothing found")(attempt(device, creature, "inspectAnimal", ...positional(options))),
      searchAnimals: device.get(Lua.array(entity), "searchAnimals"),
      capture: (aim) => confirm(device, "captureAnimal", ...positional(aim)),
      release: confirm(device, "releaseAnimal"),
      captured: Effect.catchIf(
        Effect.asSome(attempt(device, creature, "getCapturedAnimal")),
        (error: ApFailure) => error._tag === "PeripheralCallError" && error.message.includes("Exception"),
        () => Effect.succeedNone,
      ),
      cooldowns: {
        ...base.cooldowns,
        useOnAnimal: cooldown(device, "useOnAnimal"),
        capture: cooldown(device, "captureAnimal"),
      },
    };
  },
);
