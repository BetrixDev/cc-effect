import * as Data from "effect/Data";

/** Crafting needs a crafting table equipped on one side. */
export class NoWorkbench extends Data.TaggedError("NoWorkbench") {}

/** The items in the turtle's inventory don't make a recipe. */
export class NoRecipe extends Data.TaggedError("NoRecipe") {}
