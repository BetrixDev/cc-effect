import { Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import { core, interact } from "../internal/automata.ts";
import type { ApFailure } from "../internal/call.ts";
import type { Automata } from "./Automata.ts";
import type { Interaction } from "./results.ts";

/** A Weak Automata Core (`weak_automata`, not the overpowered one): the core you grow into others. */
export interface WeakAutomata extends Automata {
  /**
   * Feeds a mechanical soul (in the selected slot) to the entity in front: how the Weak core
   * becomes an End or Husbandry core.
   */
  readonly feedSoul: Effect.Effect<Interaction, ApFailure>;
}

export const WeakAutomata = Peripheral.kind(
  ["weak_automata", "weakAutomata"],
  (device): WeakAutomata => ({ ...core(device), feedSoul: interact(device, "feedSoul") }),
);
