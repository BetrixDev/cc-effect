import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { DigError, PlaceError } from "../errors/failures.ts";
import type { InventoryFull, ItemNotFound } from "../errors/items.ts";
import { NoTool, TurtleActionFailed } from "../errors/tools.ts";
import type { Block, Direction, From, ToolSide } from "../types.ts";
import type { Ctx } from "./context.ts";
import { optional, towards } from "./context.ts";
import type { InventoryOps } from "./inventory.ts";
import { itemFailure, placeFailure, toolFailure } from "./reasons.ts";

const stateValue: Lua.Decoder<string | number | boolean> = (value) =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? Option.some(value)
    : Option.none();

const block: Lua.Decoder<Block> = (value) => {
  const get = Lua.at(value);

  return Option.all({ raw: Lua.record(value), name: get("name", Lua.string) }).pipe(
    Option.map(({ raw, name }) => ({
      name,
      state: Option.getOrElse(get("state", Lua.dict(stateValue)), () => ({})),
      tags: Lua.keysOf(raw["tags"]),
      raw,
    })),
  );
};

interface ToolOptions {
  readonly tool?: ToolSide | undefined;
}

export const world = (ctx: Ctx, items: InventoryOps) => {
  const toolAction =
    <E>(
      action: "dig" | "attack",
      nothing: string,
      failure: (direction: Direction, tool: ToolSide | undefined, reason: string) => E,
    ) =>
    (direction: Direction = "front", options?: ToolOptions): Effect.Effect<boolean, E> =>
      ctx.locked(
        Effect.flatMap(ctx.attempt(towards(action, direction), ...optional(options?.tool)), (refused) => {
          if (Option.isNone(refused)) {
            return Effect.succeed(true);
          }

          return refused.value === nothing
            ? Effect.succeed(false)
            : Effect.fail(failure(direction, options?.tool, refused.value));
        }),
      );

  const dig = toolAction("dig", "Nothing to dig here", (direction, tool, reason): DigError =>
    toolFailure("dig", direction, tool, reason),
  );

  const attack = toolAction("attack", "Nothing to attack here", (_direction, tool, reason) =>
    reason.startsWith("No tool")
      ? new NoTool({ action: "attack", tool })
      : new TurtleActionFailed({ action: "attack", message: reason }),
  );

  const place = (direction: Direction = "front", options?: From & { readonly text?: string | undefined }) =>
    items.using(options, (slot) =>
      Effect.flatMap(ctx.attempt(towards("place", direction), ...optional(options?.text)), (refused) =>
        Option.isNone(refused)
          ? Effect.void
          : Effect.fail<PlaceError>(placeFailure(direction, slot, refused.value)),
      ),
    );

  const detect = (direction: Direction = "front") => ctx.get(Lua.boolean, towards("detect", direction));

  const inspect = (direction: Direction = "front") =>
    Effect.flatMap(ctx.call(towards("inspect", direction)), ([found, data]) =>
      found === true ? Effect.succeed(block(data)) : Effect.succeed(Option.none<Block>()),
    );

  const compare = (direction: Direction = "front", from?: From) =>
    items.using(from, () => ctx.get(Lua.boolean, towards("compare", direction)));

  const drop = (direction: Direction = "front", options?: From & { readonly count?: number | undefined }) =>
    items.using(options, (slot) =>
      Effect.gen(function* () {
        const before = yield* items.countIn(slot);
        const refused = yield* ctx.attempt(towards("drop", direction), ...optional(options?.count));

        if (Option.isSome(refused)) {
          return yield* itemFailure("drop", direction, slot, refused.value);
        }

        return before - (yield* items.countIn(slot));
      }),
    );

  const suck = (direction: Direction = "front", options?: { readonly count?: number | undefined }) =>
    ctx.locked(
      Effect.flatMap(
        Effect.zip(items.selected, ctx.attempt(towards("suck", direction), ...optional(options?.count))),
        ([slot, refused]): Effect.Effect<boolean, InventoryFull | ItemNotFound | TurtleActionFailed> => {
          if (Option.isNone(refused)) {
            return Effect.succeed(true);
          }

          return refused.value === "No items to take"
            ? Effect.succeed(false)
            : Effect.fail(itemFailure("suck", direction, slot, refused.value));
        },
      ),
    );

  return { dig, attack, place, detect, inspect, compare, drop, suck };
};
