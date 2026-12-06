import { Lua, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import { cooldown } from "../internal/abilities.ts";
import { core } from "../internal/automata.ts";
import { attempt, confirm } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import type { Automata, AutomataCooldowns } from "./Automata.ts";

/**
 * An End Automata Core (`end_automata` or `overpowered_end_automata`): saves points in its
 * dimension and teleports the turtle to them.
 */
export interface EndAutomata extends Automata {
  /** The saved points' names. */
  readonly points: Effect.Effect<ReadonlyArray<string>, ApFailure>;
  /** Saves the turtle's position as `name`, replacing a point of that name. */
  readonly savePoint: (name: string) => Effect.Effect<void, ApFailure>;
  readonly deletePoint: (name: string) => Effect.Effect<void, ApFailure>;
  /** Teleports the turtle to the point. Costs fuel by distance. */
  readonly warp: (name: string) => Effect.Effect<void, ApFailure>;
  /** The fuel a warp to the point costs; `None` if no point has that name. */
  readonly warpCost: (name: string) => Effect.Effect<Option.Option<number>, ApFailure>;
  /** Blocks (Manhattan) from the turtle to the point; `None` if no point has that name. */
  readonly distanceTo: (name: string) => Effect.Effect<Option.Option<number>, ApFailure>;
  readonly cooldowns: AutomataCooldowns & { readonly warp: Effect.Effect<number, ApFailure> };
}

export const EndAutomata = Peripheral.kind(
  ["end_automata", "overpowered_end_automata", "endAutomata", "overpoweredEndAutomata"],
  (device): EndAutomata => {
    const base = core(device);
    const points = attempt(device, Lua.strings, "points");

    const ifSaved = (name: string, method: string) =>
      Effect.flatMap(points, (saved) =>
        saved.includes(name)
          ? Effect.asSome(attempt(device, Lua.number, method, name))
          : Effect.succeedNone,
      );

    return {
      ...base,
      points,
      savePoint: (name) => confirm(device, "savePoint", name),
      deletePoint: (name) => confirm(device, "deletePoint", name),
      warp: (name) => confirm(device, "warpToPoint", name),
      warpCost: (name) => ifSaved(name, "estimateWarpCost"),
      distanceTo: (name) => ifSaved(name, "distanceToPoint"),
      cooldowns: { ...base.cooldowns, warp: cooldown(device, "warp") },
    };
  },
);
