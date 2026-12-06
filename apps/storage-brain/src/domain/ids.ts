/** What an id typed in chat turned out to mean. */
export type Resolved =
  | { readonly _tag: "Found"; readonly id: string; readonly known: boolean }
  | { readonly _tag: "Ambiguous"; readonly ids: ReadonlyArray<string> }
  | { readonly _tag: "Unknown"; readonly suggestions: ReadonlyArray<string> };

/** What `resolve` matches against: resources in storage, or ones there is a pattern for. */
export interface Known {
  readonly id: string;
  readonly name: string;
}

const pathOf = (id: string) => id.slice(id.indexOf(":") + 1);

const asWords = (text: string) => text.toLowerCase().replaceAll("_", " ");

const unique = (ids: ReadonlyArray<string>) => [...new Set(ids)];

/**
 * Finds the resource a player meant. A full id (`ae2:silicon`) is taken as it is. A bare one
 * (`silicon`, `iron_ingot`) or a display name with underscores (`iron_ingot` for "Iron Ingot")
 * matches the known resources: one match is found, several are ambiguous unless one of them is
 * `minecraft:`'s. With no match, a bare id means `minecraft:<id>`, as long as nothing else
 * contains it; otherwise those are suggested.
 */
export const resolve = (typed: string, known: ReadonlyArray<Known>): Resolved => {
  const token = typed.toLowerCase();

  if (token.includes(":")) {
    return { _tag: "Found", id: token, known: known.some((each) => each.id === token) };
  }

  const matches = unique(
    known.flatMap((each) =>
      pathOf(each.id) === token || asWords(each.name) === asWords(token) ? [each.id] : [],
    ),
  );

  const vanilla = `minecraft:${token}`;

  if (matches.length === 1) {
    return { _tag: "Found", id: matches[0] ?? vanilla, known: true };
  }

  if (matches.length > 1) {
    return matches.includes(vanilla)
      ? { _tag: "Found", id: vanilla, known: true }
      : { _tag: "Ambiguous", ids: matches.toSorted() };
  }

  const near = unique(
    known.flatMap((each) =>
      each.id.includes(token) || asWords(each.name).includes(asWords(token)) ? [each.id] : [],
    ),
  )
    .toSorted()
    .slice(0, 4);

  return near.length === 0
    ? { _tag: "Found", id: vanilla, known: false }
    : { _tag: "Unknown", suggestions: near };
};

/** A display name for an id with none: `minecraft:iron_ingot` → `Iron Ingot`. */
export const nameFromId = (id: string): string =>
  pathOf(id)
    .split("_")
    .filter((word) => word.length > 0)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");
