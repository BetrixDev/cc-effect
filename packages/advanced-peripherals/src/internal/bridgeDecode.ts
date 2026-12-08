import { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";
import type { CraftingTask } from "../storage/CraftingJob.ts";
import type { Pattern, PatternInput, ResourceFilter } from "../storage/patterns.ts";
import { stack } from "./decode.ts";
import { opt } from "./fields.ts";
import { filter } from "./encode.ts";
import type { FilterTable } from "./encode.ts";

/** A `ResourceFilter` as AP's generic filter table. */
export const resourceFilter = (input: ResourceFilter): FilterTable => {
  if (typeof input === "object" && "item" in input) {
    return filter(input.item, "item");
  }

  if (typeof input === "object" && "fluid" in input) {
    return filter(input.fluid, "fluid");
  }

  return typeof input === "object" && "chemical" in input
    ? filter(input.chemical, "chemical")
    : filter(input);
};

const stacks = Lua.array(stack);

const none = () => [];

const patternInput: Lua.Decoder<PatternInput> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.match(opt(raw, "primaryInput", stack), {
      onSome: (primary) =>
        Option.some({
          options: [primary, ...Option.getOrElse(opt(raw, "possibleInputs", stacks), none)],
          multiplier: opt(raw, "multiplier", Lua.number),
          raw,
        }),
      onNone: () => Option.map(stacks(raw), (options) => ({ options, multiplier: Option.none(), raw })),
    }),
  );

/** An autocrafting pattern. */
export const pattern: Lua.Decoder<Pattern> = (value) =>
  Option.flatMap(Lua.record(value), (raw) => {
    const get = Lua.at(raw);

    return Option.map(
      Option.all({
        outputs: get("outputs", stacks),
        inputs: get("inputs", Lua.array(patternInput)),
        patternType: get("patternType", Lua.string),
      }),
      (fields) => ({
        ...fields,
        primaryOutput: get("primaryOutput", stack),
        id: get("id", Lua.string),
        raw,
      }),
    );
  });

const nonNegative = (n: number) => n >= 0;

/** A crafting task; AP gives `-1` for a missing job id or crafted count, and 0.8 `bridgeId`. */
export const craftingTask: Lua.Decoder<CraftingTask> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.map(opt(raw, "quantity", Lua.number), (quantity) => ({
      id: opt(raw, "id", Lua.string),
      jobId: Option.filter(
        Option.orElse(opt(raw, "bridge_id", Lua.number), () => opt(raw, "bridgeId", Lua.number)),
        nonNegative,
      ),
      resource: opt(raw, "resource", stack),
      quantity,
      crafted: Option.filter(opt(raw, "crafted", Lua.number), nonNegative),
      completion: opt(raw, "completion", Lua.number),
      raw,
    })),
  );
