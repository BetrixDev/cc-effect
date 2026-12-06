import { Lua } from "@cc-effect/cc";
import type { ItemDetail, Stack } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { ItemNotFound } from "../errors/items.ts";
import type { From, ItemMatch } from "../types.ts";
import type { Ctx } from "./context.ts";
import { optional } from "./context.ts";
import { itemFailure } from "./reasons.ts";

export const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const;

const stackIn =
  (slot: number): Lua.Decoder<Option.Option<Stack>> =>
  (value) => {
    if (value === undefined) {
      return Option.some(Option.none());
    }

    const get = Lua.at(value);

    return Option.map(
      Option.all({ name: get("name", Lua.string), count: get("count", Lua.number) }),
      (found) => Option.some({ slot, ...found, nbt: get("nbt", Lua.string) }),
    );
  };

const sameItem = (a: Stack, b: Stack) =>
  a.name === b.name && Option.getOrUndefined(a.nbt) === Option.getOrUndefined(b.nbt);

const describe = (match: ItemMatch | undefined) => (typeof match === "string" ? match : undefined);

export const inventory = (ctx: Ctx) => {
  const stack = (slot: number) => ctx.get(stackIn(slot), "getItemDetail", slot);

  const list = Effect.map(Effect.forEach(SLOTS, stack), (slots) => slots.flatMap(Option.toArray));

  const item = (slot: number): Effect.Effect<Option.Option<ItemDetail>> =>
    ctx.get(Lua.optional(Lua.itemDetail), "getItemDetail", slot, true);

  const test = (match: ItemMatch) => (candidate: Stack) => {
    if (typeof match === "function") {
      return Effect.succeed(match(candidate));
    }

    if (!match.startsWith("#")) {
      return Effect.succeed(candidate.name === match);
    }

    const tag = match.slice(1);

    return Effect.map(
      item(candidate.slot),
      Option.exists((detail) => detail.tags.includes(tag)),
    );
  };

  const matching = (match: ItemMatch | undefined) =>
    Effect.gen(function* () {
      const stacks = yield* list;

      if (match === undefined) {
        return stacks;
      }

      const found: Array<Stack> = [];

      for (const candidate of stacks) {
        if (yield* test(match)(candidate)) {
          found.push(candidate);
        }
      }

      return found;
    });

  const find = (match: ItemMatch) =>
    Effect.gen(function* () {
      for (const candidate of yield* list) {
        if (yield* test(match)(candidate)) {
          return Option.some(candidate);
        }
      }

      return Option.none<Stack>();
    });

  const selected = ctx.get(Lua.number, "getSelectedSlot");

  const select = (slot: number) => Effect.asVoid(ctx.call("select", slot));

  const slotFor = (from: From | undefined): Effect.Effect<number, ItemNotFound> => {
    if (from?.slot !== undefined) {
      return Effect.succeed(from.slot);
    }

    const wanted = from?.item;

    return wanted === undefined
      ? selected
      : Effect.flatMap(find(wanted), (found) =>
          Option.isSome(found)
            ? Effect.succeed(found.value.slot)
            : Effect.fail(new ItemNotFound({ item: describe(wanted) })),
        );
  };

  const using = <A, E>(from: From | undefined, use: (slot: number) => Effect.Effect<A, E>) =>
    ctx.locked(
      Effect.flatMap(slotFor(from), (slot) =>
        from?.slot === undefined && from?.item === undefined
          ? use(slot)
          : Effect.flatMap(select(slot), () => use(slot)),
      ),
    );

  const countIn = (slot: number) => ctx.get(Lua.number, "getItemCount", slot);

  const transfer = (options: {
    readonly from: number;
    readonly to: number;
    readonly count?: number | undefined;
  }) =>
    ctx.locked(
      Effect.gen(function* () {
        yield* select(options.from);

        const before = yield* countIn(options.from);
        const refused = yield* ctx.attempt("transferTo", ...optional(options.to, options.count));

        if (Option.isSome(refused)) {
          return yield* itemFailure("transfer", undefined, options.from, refused.value);
        }

        return before - (yield* countIn(options.from));
      }),
    );

  const compact = ctx.locked(
    Effect.gen(function* () {
      const bySlot = new Map((yield* list).map((found) => [found.slot, found]));

      for (const from of SLOTS.toReversed()) {
        for (const to of SLOTS) {
          const source = bySlot.get(from);
          const target = bySlot.get(to);

          if (to < from && source !== undefined && target !== undefined && sameItem(source, target)) {
            const space = yield* ctx.get(Lua.number, "getItemSpace", to);
            const moved = Math.min(space, source.count);

            if (moved > 0) {
              yield* select(from);

              yield* ctx.call("transferTo", to, moved);

              bySlot.set(to, { ...target, count: target.count + moved });

              if (moved === source.count) {
                bySlot.delete(from);
              } else {
                bySlot.set(from, { ...source, count: source.count - moved });
              }
            }
          }
        }
      }
    }),
  );

  return { list, item, matching, find, selected, select, using, countIn, transfer, compact };
};

export type InventoryOps = ReturnType<typeof inventory>;
