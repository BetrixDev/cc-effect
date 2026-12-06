import type { Lua, Stack } from "@cc-effect/cc";

/** Where a turtle digs, places, inspects, drops or sucks: in front of it, above or below. */
export type Direction = "front" | "up" | "down";

/** A step a turtle can take. */
export type Move = "forward" | "back" | "up" | "down";

/** Which of the turtle's two upgrade sides holds a tool. */
export type ToolSide = "left" | "right";

/**
 * Picks items in the turtle's inventory: an item id (`"minecraft:torch"`), a tag with a leading `#`
 * (`"#minecraft:logs"`, which reads each slot's details: a tick per occupied slot), or a test on a
 * stack.
 */
export type ItemMatch = string | ((stack: Stack) => boolean);

/**
 * Which slot an action takes its items from: `slot`, else the first slot holding an `item` match,
 * else the selected slot. The turtle selects that slot, and leaves it selected.
 */
export interface From {
  readonly slot?: number | undefined;
  readonly item?: ItemMatch | undefined;
}

/** A block, as `inspect` describes it. */
export interface Block {
  readonly name: string;
  /** Block state properties: `facing`, `axis`, `waterlogged`, ... */
  readonly state: Readonly<Record<string, string | number | boolean>>;
  readonly tags: ReadonlyArray<string>;
  /** The whole table CC returned. */
  readonly raw: Lua.LuaRecord;
}
