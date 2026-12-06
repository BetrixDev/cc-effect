import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { NoRecipe, NoWorkbench } from "../errors/crafting.ts";
import { TurtleActionFailed } from "../errors/tools.ts";
import type { Ctx } from "./context.ts";
import { optional } from "./context.ts";
import type { Equipped } from "./fuel.ts";

const WORKBENCH = "minecraft:crafting_table";

const isWorkbench = (side: Option.Option<Equipped>) => Option.exists(side, (item) => item.name === WORKBENCH);

export const crafting = (
  ctx: Ctx,
  equipped: Effect.Effect<{
    readonly left: Option.Option<Equipped>;
    readonly right: Option.Option<Equipped>;
  }>,
) => ({
  craft: (options?: { readonly limit?: number | undefined }) =>
    ctx.locked(
      Effect.gen(function* () {
        const { left, right } = yield* equipped;

        if (!isWorkbench(left) && !isWorkbench(right)) {
          return yield* new NoWorkbench();
        }

        const refused = yield* ctx.attempt("craft", ...optional(options?.limit));

        if (Option.isNone(refused)) {
          return;
        }

        return yield* refused.value === "No matching recipes"
          ? new NoRecipe()
          : new TurtleActionFailed({ action: "craft", message: refused.value });
      }),
    ),
});
