import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { InventoryFull, ItemNotFound, NotEnoughFuel, NotFuel } from "../errors/items.ts";
import { NotAnUpgrade, TurtleActionFailed } from "../errors/tools.ts";
import type { From, ToolSide } from "../types.ts";
import type { Ctx } from "./context.ts";
import { optional } from "./context.ts";
import { SLOTS } from "./inventory.ts";
import type { InventoryOps } from "./inventory.ts";

const level: Lua.Decoder<number> = (value) => {
  if (value === "unlimited") {
    return Option.some(Infinity);
  }

  return Lua.number(value);
};

/** An upgrade on one of the turtle's sides. */
export interface Equipped {
  readonly name: string;
  readonly nbt: Option.Option<string>;
}

const equippedItem: Lua.Decoder<Equipped> = (value) => {
  const get = Lua.at(value);

  return Option.map(get("name", Lua.string), (name) => ({ name, nbt: get("nbt", Lua.string) }));
};

const refuelFailure = (slot: number, reason: string) => {
  if (reason === "No items to combust") {
    return new ItemNotFound({ slot });
  }

  return reason === "Items not combustible"
    ? new NotFuel({ slot })
    : new TurtleActionFailed({ action: "refuel", message: reason });
};

const equipWith = (side: ToolSide) => (side === "left" ? "equipLeft" : "equipRight");

/** How to refuel: from which items, how many, or up to which level. */
export type Refuel = From & {
  readonly count?: number | undefined;
  readonly until?: number | undefined;
};

export const fuelling = (ctx: Ctx, items: InventoryOps) => {
  const fuel = ctx.get(level, "getFuelLevel");

  const fuelLimit = ctx.get(level, "getFuelLimit");

  const burn = (count: number) => ctx.attempt("refuel", count);

  const refuelFrom = (slot: number, wanted: number) =>
    Effect.gen(function* () {
      const before = yield* fuel;

      yield* items.select(slot);

      if (Option.isSome(yield* burn(0)) || Option.isSome(yield* burn(1))) {
        return before;
      }

      const after = yield* fuel;
      const each = after - before;
      const left = yield* items.countIn(slot);

      if (each > 0 && after < wanted && left > 0) {
        yield* burn(Math.min(left, Math.ceil((wanted - after) / each)));
      }

      return yield* fuel;
    });

  const refuelUntil = (until: number, from: From | undefined) =>
    ctx.locked(
      Effect.gen(function* () {
        const wanted = Math.min(until, yield* fuelLimit);
        let reached = yield* fuel;

        const slots =
          from?.slot === undefined
            ? (yield* items.matching(from?.item)).map((found) => found.slot)
            : [from.slot];

        for (const slot of slots) {
          if (reached < wanted) {
            reached = yield* refuelFrom(slot, wanted);
          }
        }

        return reached >= wanted ? reached : yield* new NotEnoughFuel({ level: reached, wanted });
      }),
    );

  const refuel = (options?: Refuel) =>
    options?.until === undefined
      ? items.using(options, (slot) =>
          Effect.flatMap(ctx.attempt("refuel", ...optional(options?.count)), (refused) =>
            Option.isSome(refused) ? Effect.fail(refuelFailure(slot, refused.value)) : fuel,
          ),
        )
      : refuelUntil(options.until, options);

  const equipped = Effect.all({
    left: ctx.get(Lua.optional(equippedItem), "getEquippedLeft"),
    right: ctx.get(Lua.optional(equippedItem), "getEquippedRight"),
  });

  const equip = (side: ToolSide, from: From) =>
    items.using(from, (slot) =>
      Effect.flatMap(
        ctx.attempt(equipWith(side)),
        (refused): Effect.Effect<void, NotAnUpgrade | TurtleActionFailed> => {
          if (Option.isNone(refused)) {
            return Effect.void;
          }

          return refused.value === "Not a valid upgrade"
            ? Effect.fail(new NotAnUpgrade({ slot }))
            : Effect.fail(new TurtleActionFailed({ action: equipWith(side), message: refused.value }));
        },
      ),
    );

  const unequip = (side: ToolSide) =>
    ctx.locked(
      Effect.gen(function* () {
        const taken = new Set((yield* items.list).map((found) => found.slot));
        const empty = SLOTS.find((slot) => !taken.has(slot));

        if (empty === undefined) {
          return yield* new InventoryFull({});
        }

        yield* items.select(empty);

        const refused = yield* ctx.attempt(equipWith(side));

        return Option.isSome(refused)
          ? yield* new TurtleActionFailed({ action: equipWith(side), message: refused.value })
          : empty;
      }),
    );

  return { fuel, fuelLimit, refuel, equipped, equip, unequip };
};
