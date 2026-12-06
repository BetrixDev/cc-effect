import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type { Native } from "../internal/native.ts";
import { Turtle } from "../Turtle.ts";
import { HANDLERS } from "./handlers.ts";
import { initial, keyOf, slotsOf } from "./state.ts";
import type { Slots } from "./state.ts";
import { Gps } from "@cc-effect/cc";
import type { Facing } from "../pose/types.ts";
import type { SimBlock, SimItem, SimWorld } from "./types.ts";

type Position = Gps.Position;

/** Where the simulated turtle is and what it holds. */
export interface Snapshot {
  readonly position: Position;
  readonly facing: Facing;
  readonly fuel: number | "unlimited";
  readonly selected: number;
  readonly inventory: ReadonlyArray<SimItem & { readonly slot: number }>;
  readonly equipped: { readonly left: Option.Option<string>; readonly right: Option.Option<string> };
}

/** A simulated turtle: its `Turtle` layer, and a view of its world for tests to check and change. */
export interface Sim {
  readonly native: Native;
  readonly layer: Layer.Layer<Turtle>;
  readonly snapshot: Effect.Effect<Snapshot>;
  readonly blockAt: (position: Position) => Effect.Effect<Option.Option<SimBlock>>;
  /** What a container at `position` holds, or the items lying there. */
  readonly itemsAt: (position: Position) => Effect.Effect<ReadonlyArray<SimItem & { readonly slot: number }>>;
  /** Puts a block (or air, for `undefined`) at `position`. */
  readonly setBlock: (position: Position, block: SimBlock | undefined) => Effect.Effect<void>;
  /** GPS for the simulated turtle: where it is, unless the world has `gps: false`. */
  readonly locate: Effect.Effect<Position, Gps.NoGpsFix>;
  /** Every `turtle` function called so far, by name, in order. */
  readonly calls: Effect.Effect<ReadonlyArray<string>>;
}

const listOf = (slots: Slots | undefined) =>
  [...(slots?.items ?? new Map<number, SimItem>())]
    .map(([slot, item]) => ({ slot, ...item }))
    .toSorted((a, b) => a.slot - b.slot);

/**
 * A turtle in a simulated world, answering every call the way CC: Tweaked does (the same values,
 * the same reasons), at once instead of taking game ticks.
 */
export const make = (world: SimWorld = {}): Sim => {
  const state = initial(world);
  const calls: Array<string> = [];

  const native: Native = {
    call: (method, args) =>
      Effect.andThen(
        Effect.yieldNow,
        Effect.suspend(() => {
          const handle = HANDLERS[method];

          if (handle === undefined) {
            return Effect.die(new Error(`turtle.${method} isn't simulated`));
          }

          calls.push(method);

          return Effect.succeed(handle(state, args));
        }),
      ),
  };

  return {
    native,
    layer: Turtle.layerNative(native),
    snapshot: Effect.sync(() => ({
      position: state.position,
      facing: state.facing,
      fuel: state.fuel,
      selected: state.selected,
      inventory: listOf(state.slots),
      equipped: {
        left: Option.fromUndefinedOr(state.equipped.get("left")),
        right: Option.fromUndefinedOr(state.equipped.get("right")),
      },
    })),
    blockAt: (position) => Effect.sync(() => Option.fromUndefinedOr(state.blocks.get(keyOf(position)))),
    itemsAt: (position) =>
      Effect.sync(() => listOf(state.containers.get(keyOf(position)) ?? state.ground.get(keyOf(position)))),
    setBlock: (position, block) =>
      Effect.sync(() => {
        const key = keyOf(position);

        state.containers.delete(key);

        if (block === undefined) {
          state.blocks.delete(key);
        } else {
          state.blocks.set(key, block);

          if (block.inventory !== undefined) {
            state.containers.set(key, slotsOf(block.inventory.size, block.inventory.items));
          }
        }
      }),
    locate: Effect.suspend(() =>
      world.gps === false
        ? Effect.fail(new Gps.NoGpsFix({ reason: "no-answer", message: "the simulated world has no GPS" }))
        : Effect.succeed(state.position),
    ),
    calls: Effect.sync(() => [...calls]),
  };
};
