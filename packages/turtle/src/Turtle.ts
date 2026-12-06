import { Events } from "@cc-effect/cc";
import type { ItemDetail, Stack } from "@cc-effect/cc";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type { NoRecipe, NoWorkbench } from "./errors/crafting.ts";
import type { DigError, DropError, MoveError, PlaceError } from "./errors/failures.ts";
import type { InventoryFull, ItemNotFound, NotEnoughFuel, NotFuel } from "./errors/items.ts";
import type { NoTool, NotAnUpgrade, NotATurtle, TurtleActionFailed } from "./errors/tools.ts";
import { makeCtx } from "./internal/context.ts";
import { crafting } from "./internal/crafting.ts";
import { fuelling } from "./internal/fuel.ts";
import type { Equipped, Refuel } from "./internal/fuel.ts";
import { inventory } from "./internal/inventory.ts";
import { movement } from "./internal/movement.ts";
import { real } from "./internal/native.ts";
import type { Native } from "./internal/native.ts";
import { world } from "./internal/world.ts";
import type { Block, Direction, From, ItemMatch, Move, ToolSide } from "./types.ts";

export type { Equipped, Native, Refuel };

/**
 * A turtle. Each action that moves the turtle, changes the world or picks a slot holds the turtle
 * for itself while it runs, so actions from different fibers never interleave; wrap a sequence in
 * `exclusive` to hold it for longer. Finding nothing (nothing to dig, nothing to take) is a value;
 * being unable to act is a typed error.
 */
export interface TurtleApi {
  /** Moves `blocks` steps (1 if not given); the error says how many were taken. */
  readonly move: (direction: Move, blocks?: number) => Effect.Effect<void, MoveError>;
  readonly forward: (blocks?: number) => Effect.Effect<void, MoveError>;
  readonly back: (blocks?: number) => Effect.Effect<void, MoveError>;
  readonly up: (blocks?: number) => Effect.Effect<void, MoveError>;
  readonly down: (blocks?: number) => Effect.Effect<void, MoveError>;
  readonly turnLeft: Effect.Effect<void>;
  readonly turnRight: Effect.Effect<void>;
  readonly turnAround: Effect.Effect<void>;

  /** Breaks the block (`front` if not given): `false` when there was nothing to dig. */
  readonly dig: (
    direction?: Direction,
    options?: { readonly tool?: ToolSide | undefined },
  ) => Effect.Effect<boolean, DigError>;
  /** Attacks: `false` when there was nothing to hit. */
  readonly attack: (
    direction?: Direction,
    options?: { readonly tool?: ToolSide | undefined },
  ) => Effect.Effect<boolean, NoTool | TurtleActionFailed>;
  /** Places a block from `options`' slot; `text` is written on a sign. */
  readonly place: (
    direction?: Direction,
    options?: From & { readonly text?: string | undefined },
  ) => Effect.Effect<void, PlaceError>;
  /** Whether a block (not an entity, not a fluid) is there. */
  readonly detect: (direction?: Direction) => Effect.Effect<boolean>;
  /** The block there, or `None` for air. */
  readonly inspect: (direction?: Direction) => Effect.Effect<Option.Option<Block>>;
  /** Whether the block there is the item in `from`'s slot. */
  readonly compare: (direction?: Direction, from?: From) => Effect.Effect<boolean, ItemNotFound>;
  /** Drops items from one slot into the inventory there, or onto the ground: how many went. */
  readonly drop: (
    direction?: Direction,
    options?: From & { readonly count?: number | undefined },
  ) => Effect.Effect<number, DropError>;
  /** Takes items from the inventory there, or off the ground: `false` when there were none. */
  readonly suck: (
    direction?: Direction,
    options?: { readonly count?: number | undefined },
  ) => Effect.Effect<boolean, InventoryFull | ItemNotFound | TurtleActionFailed>;

  /** The occupied slots, in slot order. */
  readonly list: Effect.Effect<ReadonlyArray<Stack>>;
  /** Everything about the stack in `slot` (a tick: it runs on the main thread). */
  readonly item: (slot: number) => Effect.Effect<Option.Option<ItemDetail>>;
  /** The first slot holding a match. */
  readonly find: (item: ItemMatch) => Effect.Effect<Option.Option<Stack>>;
  /** How many matching items (all items, if not given) the turtle holds. */
  readonly count: (item?: ItemMatch) => Effect.Effect<number>;
  readonly emptySlots: Effect.Effect<number>;
  readonly selected: Effect.Effect<number>;
  readonly select: (slot: number) => Effect.Effect<void>;
  /** Moves items between two of the turtle's slots: how many moved. */
  readonly transfer: (options: {
    readonly from: number;
    readonly to: number;
    readonly count?: number | undefined;
  }) => Effect.Effect<number, ItemNotFound | InventoryFull | TurtleActionFailed>;
  /** Merges partial stacks of the same item into the earliest slots holding it. */
  readonly compact: Effect.Effect<void>;
  /** Each change to the turtle's inventory (`turtle_inventory`). */
  readonly changes: Stream.Stream<true>;

  /** The fuel level; `Infinity` when the server doesn't use fuel. */
  readonly fuel: Effect.Effect<number>;
  readonly fuelLimit: Effect.Effect<number>;
  /**
   * Burns items for fuel: the new level. With `until`, burns only as many as it takes to reach it
   * (or the limit), from `slot`, or from every slot holding an `item` match (any item if not
   * given), skipping what doesn't burn.
   */
  readonly refuel: (
    options?: Refuel,
  ) => Effect.Effect<number, ItemNotFound | NotFuel | NotEnoughFuel | TurtleActionFailed>;
  readonly equipped: Effect.Effect<{
    readonly left: Option.Option<Equipped>;
    readonly right: Option.Option<Equipped>;
  }>;
  /** Equips the item from `from`'s slot on `side`; what was there before goes into that slot. */
  readonly equip: (
    side: ToolSide,
    from: From,
  ) => Effect.Effect<void, ItemNotFound | NotAnUpgrade | TurtleActionFailed>;
  /** Takes the upgrade off `side` into an empty slot: that slot. */
  readonly unequip: (side: ToolSide) => Effect.Effect<number, InventoryFull | TurtleActionFailed>;
  /**
   * Crafts with a crafting table equipped: the recipe laid out in the top-left 3×3 slots, nothing
   * else in the inventory. `limit` caps the crafts (64 if not given; 0 only checks the recipe).
   */
  readonly craft: (options?: {
    readonly limit?: number | undefined;
  }) => Effect.Effect<void, NoWorkbench | NoRecipe | TurtleActionFailed>;

  /** Runs `effect` with the turtle to itself: no other fiber's actions run in between. */
  readonly exclusive: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

/** A `TurtleApi` driving `native`. */
export const make = (native: Native): Effect.Effect<TurtleApi> =>
  Effect.map(makeCtx(native), (ctx): TurtleApi => {
    const items = inventory(ctx);
    const fuel = fuelling(ctx, items);

    return {
      ...movement(ctx),
      ...world(ctx, items),
      ...fuel,
      ...crafting(ctx, fuel.equipped),
      list: items.list,
      item: items.item,
      find: items.find,
      count: (item) =>
        Effect.map(items.matching(item), (stacks) => stacks.reduce((sum, stack) => sum + stack.count, 0)),
      emptySlots: Effect.map(items.list, (stacks) => 16 - stacks.length),
      selected: items.selected,
      select: items.select,
      transfer: items.transfer,
      compact: items.compact,
      changes: Events.stream("turtle_inventory").pipe(Stream.map(() => true as const)),
      exclusive: ctx.locked,
    };
  });

/**
 * The turtle as a service: `Turtle.layer` for the turtle the program runs on, `layerNative` for
 * any other `Native` (a simulated world, a turtle driven from afar).
 */
export class Turtle extends Context.Service<Turtle, TurtleApi>()("@cc-effect/turtle/Turtle") {
  static readonly layer: Layer.Layer<Turtle, NotATurtle> = Layer.effect(Turtle, Effect.flatMap(real, make));

  static readonly layerNative = (native: Native): Layer.Layer<Turtle> => Layer.effect(Turtle, make(native));
}
