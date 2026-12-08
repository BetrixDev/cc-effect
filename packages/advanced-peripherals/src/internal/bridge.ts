import { Lua } from "@cc-effect/cc";
import type { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { craftingEvents } from "../storage/CraftingJob.ts";
import type { CraftingJob } from "../storage/CraftingJob.ts";
import { ApError } from "../types/errors.ts";
import type { PatternFilter } from "../storage/patterns.ts";
import type { CraftableResources, StorageBridge, StorageUsage } from "../storage/StorageBridge.ts";
import type { ResourceType } from "../types/common.ts";
import type { ChemicalFilter, FluidFilter, ItemFilter } from "../types/filters.ts";
import type { ChemicalStack, FluidStack, ItemStack } from "../types/stacks.ts";
import { craftingTask, pattern, resourceFilter } from "./bridgeDecode.ts";
import { attempt } from "./call.ts";
import type { ApFailure } from "./call.ts";
import { craftingJob, luaCraftJob } from "./craftJob.ts";
import { chemicalStack, fluidStack, itemStack } from "./decode.ts";
import { filter, nameOf } from "./encode.ts";
import { hasMethod } from "./versions.ts";

const names = { item: "Item", fluid: "Fluid", chemical: "Chemical" } as const;

const notFound = new Set(["NOT_FOUND", "NO_PATTERN_FOUND"]);

const isNotFound = (error: ApFailure) => error._tag === "ApError" && notFound.has(error.reason);

const orNone = <A>(
  effect: Effect.Effect<Option.Option<A>, ApFailure>,
): Effect.Effect<Option.Option<A>, ApFailure> => Effect.catchIf(effect, isNotFound, () => Effect.succeedNone);

type CraftArgs<O> = (options: O | undefined) => ReadonlyArray<string | number | boolean>;

const noArgs = () => [];

const patternTable = (input: PatternFilter) => ({
  input: input.input === undefined ? undefined : resourceFilter(input.input),
  output: input.output === undefined ? undefined : resourceFilter(input.output),
});

/**
 * Builds the calls every bridge shares, and those for each resource type. Advanced Peripherals 0.8
 * renamed `getTotal*Storage` to `getMax*Storage` and takes the inventory before the filter when
 * moving resources.
 */
export const bridgeOf = (device: Peripheral.Device, prefix: "ae" | "rs") => {
  const number = (method: string) => attempt(device, Lua.number, method);

  const modern = hasMethod(device, "getMaxItemStorage");

  const total = modern ? "Max" : "Total";

  const move = (method: string, input: ReturnType<typeof filter>, inventory: string) =>
    modern
      ? attempt(device, Lua.number, method, inventory, input)
      : attempt(device, Lua.number, method, input, inventory);

  const usage = (resource: string, external: boolean): Effect.Effect<StorageUsage, ApFailure> => {
    const infix = external ? "External" : "";

    return Effect.all({
      total: number(`get${total}${infix}${resource}Storage`),
      used: number(`getUsed${infix}${resource}Storage`),
      available: number(`getAvailable${infix}${resource}Storage`),
    });
  };

  const craftJob = (method: string, ...args: ReadonlyArray<unknown>): Effect.Effect<CraftingJob, ApFailure> =>
    Effect.flatMap(attempt(device, luaCraftJob, method, ...args), (job) =>
      craftingJob(device.name, prefix, job),
    );

  const resources = <S, F extends ItemFilter | FluidFilter | ChemicalFilter, O = never>(
    type: ResourceType,
    decode: Lua.Decoder<S>,
    craftArgs: CraftArgs<O> = noArgs,
  ): CraftableResources<S, F, O> => {
    const name = names[type];
    const optionalFilter = (input: F | undefined) => (input === undefined ? [] : [filter(input)]);

    return {
      get: (input) => orNone(attempt(device, Lua.optional(decode), `get${name}`, filter(input))),
      list: (input) => attempt(device, Lua.array(decode), `get${name}s`, ...optionalFilter(input)),
      craftable: (input) =>
        attempt(device, Lua.array(decode), `getCraftable${name}s`, ...optionalFilter(input)),
      import: (input, from) => move(`import${name}`, filter(input), nameOf(from)),
      export: (input, to) => move(`export${name}`, filter(input), nameOf(to)),
      craft: (input, options) => craftJob(`craft${name}`, filter(input), ...craftArgs(options)),
      storage: usage(name, false),
      externalStorage: usage(name, true),
      isCraftable: (input) => attempt(device, Lua.boolean, "isCraftable", filter(input, type)),
      isCrafting: (input) => attempt(device, Lua.boolean, "isCrafting", filter(input, type)),
      cancelCrafting: (input) => attempt(device, Lua.number, "cancelCraftingTasks", filter(input, type)),
    };
  };

  const shared: StorageBridge = {
    name: device.name,
    isConnected: device.get(Lua.boolean, "isConnected"),
    isOnline: attempt(device, Lua.boolean, "isOnline"),
    energy: Effect.all({
      stored: number("getStoredEnergy"),
      capacity: number("getEnergyCapacity"),
      usage: number("getEnergyUsage"),
    }),
    patterns: attempt(device, Lua.array(pattern), "getPatterns"),
    pattern: (input) =>
      input.input === undefined && input.output === undefined
        ? Effect.fail(new ApError({ peripheral: device.name, method: "getPatterns", reason: "NO_FILTER" }))
        : orNone(attempt(device, Lua.optional(pattern), "getPatterns", patternTable(input))),
    craftingTasks: attempt(device, Lua.array(craftingTask), "getCraftingTasks"),
    craftingJob: (id) =>
      orNone(attempt(device, Lua.optional(luaCraftJob), "getCraftingTask", id)).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.succeedNone,
            onSome: (job) => Effect.asSome(craftingJob(device.name, prefix, job)),
          }),
        ),
      ),
    craftingEvents: craftingEvents(prefix),
  };

  return {
    shared,
    items: <O = never>(craftArgs?: CraftArgs<O>) =>
      resources<ItemStack, ItemFilter, O>("item", itemStack, craftArgs),
    fluids: <O = never>(craftArgs?: CraftArgs<O>) =>
      resources<FluidStack, FluidFilter, O>("fluid", fluidStack, craftArgs),
    chemicals: <O = never>(craftArgs?: CraftArgs<O>) =>
      resources<ChemicalStack, ChemicalFilter, O>("chemical", chemicalStack, craftArgs),
  };
};
