import type { RedstoneRequester, StockFilter } from "../src/index.ts";
import { Match } from "../src/index.ts";

declare const requester: RedstoneRequester;

export const filters: ReadonlyArray<StockFilter> = [
  { name: "iron_ingot", limit: 64 },
  { name: Match.glob("*_log"), tags: ["minecraft:logs"] },
  { count: Match.any(Match.below(4), Match.above(1000)) },
];

export const slots = requester.setItems([
  "minecraft:iron_ingot",
  false,
  { name: "minecraft:stick", count: 4 },
]);

// @ts-expect-error an empty slot is `false`, not `undefined`
export const hole = requester.setItems(["minecraft:iron_ingot", undefined]);
