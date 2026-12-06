import { OK, refuse } from "./results.ts";
import type { Results } from "./results.ts";
import { take } from "./stacks.ts";
import type { State } from "./state.ts";
import { give } from "./world.ts";

const totalsOf = (state: State) => {
  const totals = new Map<string, number>();

  for (const item of state.slots.items.values()) {
    totals.set(item.name, (totals.get(item.name) ?? 0) + item.count);
  }

  return totals;
};

const consume = (state: State, name: string, count: number) => {
  let left = count;

  for (let slot = 1; slot <= state.slots.size && left > 0; slot++) {
    const there = state.slots.items.get(slot);

    if (there?.name === name) {
      const used = Math.min(left, there.count);

      take(state.slots, slot, used);

      left -= used;
    }
  }
};

/** `craft`: the first recipe whose ingredients are exactly what the turtle holds (in enough numbers). */
export const craft = (state: State, limit: number | undefined): Results => {
  const totals = totalsOf(state);

  const recipe = state.recipes.find(
    ({ ingredients }) =>
      [...totals.keys()].every((name) => ingredients[name] !== undefined) &&
      Object.entries(ingredients).every(([name, need]) => (totals.get(name) ?? 0) >= need),
  );

  if (recipe === undefined) {
    return refuse("No matching recipes");
  }

  const ingredients = Object.entries(recipe.ingredients);

  const crafts = Math.min(
    limit ?? 64,
    ...ingredients.map(([name, need]) => Math.floor((totals.get(name) ?? 0) / need)),
  );

  if (crafts > 0) {
    for (const [name, need] of ingredients) {
      consume(state, name, need * crafts);
    }

    give(state, { ...recipe.result, count: recipe.result.count * crafts });
  }

  return OK;
};
