import { readFileSync } from "node:fs";
import { join } from "node:path";

const recipes = join(
  process.cwd(),
  "..",
  "..",
  "mod",
  "common",
  "src",
  "main",
  "resources",
  "data",
  "cceffect",
  "recipe",
);

const names = new Map([
  ["minecraft:writable_book", "Book and Quill"],
  ["computercraft:wired_modem", "Wired Modem"],
]);

interface Shaped {
  readonly pattern: ReadonlyArray<string>;
  readonly key: Readonly<Record<string, { readonly item: string }>>;
}

const isShaped = (value: unknown): value is Shaped =>
  typeof value === "object" &&
  value !== null &&
  "pattern" in value &&
  "key" in value &&
  Array.isArray(value.pattern);

const nameOf = (item: string) =>
  names.get(item) ??
  (item.split(":")[1] ?? item)
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

/** A shaped crafting recipe from the mod's own data, as a 3x3 grid of item names. */
export function Recipe({ id }: { readonly id: string }) {
  const parsed: unknown = JSON.parse(readFileSync(join(recipes, `${id}.json`), "utf8"));

  if (!isShaped(parsed)) {
    throw new Error(`${id} isn't a shaped crafting recipe`);
  }

  const recipe = parsed;

  const cells = recipe.pattern.flatMap((row, y) =>
    row.split("").map((symbol, x) => ({
      key: `${x}-${y}`,
      name: symbol === " " ? "" : nameOf(recipe.key[symbol]?.item ?? symbol),
    })),
  );

  return (
    <div className="not-prose my-4 grid w-60 grid-cols-3 gap-1">
      {cells.map((cell) => (
        <div
          key={cell.key}
          className="flex aspect-square items-center justify-center rounded-md border bg-fd-card p-1 text-center text-xs text-fd-muted-foreground"
        >
          {cell.name}
        </div>
      ))}
    </div>
  );
}
