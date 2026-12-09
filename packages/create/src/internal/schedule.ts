import { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";
import type { Comparison, Condition, Instruction, TimeUnit } from "../trains/schedule/schedule.ts";
import type { ReadSchedule, ScheduleEntry, TrainSchedule } from "../trains/schedule/TrainSchedule.ts";
import type { LuaArgument } from "./call.ts";

const timeUnits: ReadonlyArray<TimeUnit> = ["ticks", "seconds", "minutes"];

const comparisons: ReadonlyArray<Comparison> = [">", "<", "="];

const intervals = [24_000, 12_000, 6000, 4000, 3000, 2000, 1000, 750, 500, 250] as const;

const numberOf = (data: Lua.LuaRecord, key: string, fallback: number) => {
  const value = data[key];

  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  return typeof value === "number" ? value : fallback;
};

const textOf = (data: Lua.LuaRecord, key: string) => {
  const value = data[key];

  return typeof value === "string" ? value : "";
};

const itemOf = (value: Lua.LuaValue): Option.Option<string> =>
  Lua.field("id", Lua.string)(value).pipe(Option.filter((id) => id !== "minecraft:air"));

const itemTable = (item: Option.Option<string>) =>
  Option.match(item, { onNone: () => ({}), onSome: (id) => ({ id, count: 1 }) });

const entryParts = (value: Lua.LuaValue) =>
  Option.map(Lua.field("id", Lua.string)(value), (id) => ({
    id,
    data: Option.getOrElse(Lua.field("data", Lua.record)(value), (): Lua.LuaRecord => ({})),
  }));

const decodeInstruction = (value: Lua.LuaValue): Option.Option<Instruction> =>
  Option.map(entryParts(value), ({ id, data }): Instruction => {
    switch (id) {
      case "create:destination":
        return { _tag: "Destination", station: textOf(data, "text") };
      case "create:rename":
        return { _tag: "Rename", title: textOf(data, "text") };
      case "create:throttle":
        return { _tag: "Throttle", percent: numberOf(data, "value", 100) };
      case "create:package_delivery":
        return { _tag: "DeliverPackages" };
      case "create:package_retrieval":
        return { _tag: "FetchPackages", address: textOf(data, "text") };
      default:
        return { _tag: "Other", id, data };
    }
  });

const timeUnitOf = (data: Lua.LuaRecord) => timeUnits[numberOf(data, "time_unit", 1) % 3] ?? "seconds";

const comparisonOf = (data: Lua.LuaRecord) => comparisons[numberOf(data, "operator", 0) % 3] ?? ">";

const thresholdOf = (data: Lua.LuaRecord) => tonumber(textOf(data, "threshold")) ?? 0;

const frequencyOf = (data: Lua.LuaRecord): readonly [Option.Option<string>, Option.Option<string>] => {
  const slots = Lua.isRecord(data["frequency"]) ? Lua.indexed(data["frequency"]) : [];

  return [itemOf(slots[0]?.[1]), itemOf(slots[1]?.[1])];
};

const decodeCondition = (value: Lua.LuaValue): Option.Option<Condition> =>
  Option.map(entryParts(value), ({ id, data }): Condition => {
    switch (id) {
      case "create:delay":
        return { _tag: "Delay", value: numberOf(data, "value", 5), unit: timeUnitOf(data) };
      case "create:idle":
        return { _tag: "Idle", value: numberOf(data, "value", 5), unit: timeUnitOf(data) };
      case "create:time_of_day":
        return {
          _tag: "TimeOfDay",
          hour: numberOf(data, "hour", 0),
          minute: numberOf(data, "minute", 0),
          every: intervals[numberOf(data, "rotation", 0)] ?? 24_000,
        };
      case "create:item_threshold":
        return {
          _tag: "ItemThreshold",
          item: itemOf(data["item"]),
          comparison: comparisonOf(data),
          threshold: thresholdOf(data),
          measure: numberOf(data, "measure", 0) === 1 ? "stacks" : "items",
        };
      case "create:fluid_threshold":
        return {
          _tag: "FluidThreshold",
          bucket: itemOf(data["bucket"]),
          comparison: comparisonOf(data),
          threshold: thresholdOf(data),
        };
      case "create:redstone_link":
        return {
          _tag: "RedstoneLink",
          frequency: frequencyOf(data),
          powered: numberOf(data, "inverted", 0) !== 1,
        };
      case "create:player_count":
        return {
          _tag: "PlayerCount",
          count: numberOf(data, "count", 0),
          exact: numberOf(data, "exact", 0) !== 0,
        };
      case "create:powered":
        return { _tag: "Powered" };
      case "create:unloaded":
        return { _tag: "Unloaded" };
      default:
        return { _tag: "Other", id, data };
    }
  });

const decodeEntry = (value: Lua.LuaValue) =>
  Option.all({
    instruction: Option.flatMap(Lua.field("instruction", Lua.unknown)(value), decodeInstruction),
    conditions: Option.orElseSome(
      Lua.field("conditions", Lua.array(Lua.array(decodeCondition)))(value),
      () => [],
    ),
  });

/** A schedule as `getSchedule` gives it: Create's NBT, keys in snake_case. */
export const decodeSchedule: Lua.Decoder<ReadSchedule> = (value) =>
  Option.all({
    raw: Lua.record(value),
    entries: Option.flatMap(Lua.field("entries", Lua.unknown)(value), Lua.array(decodeEntry)),
  }).pipe(
    Option.map(({ raw, entries }) => ({
      raw,
      entries,
      cyclic: raw["cyclic"] === true,
      progress: Lua.number(raw["progress"]),
    })),
  );

const part = (id: string, data: { readonly [key: string]: LuaArgument }) => ({ id: `create:${id}`, data });

const encodeInstruction = (instruction: Instruction) => {
  switch (instruction._tag) {
    case "Destination":
      return part("destination", { text: instruction.station });
    case "Rename":
      return part("rename", { text: instruction.title });
    case "Throttle":
      return part("throttle", { value: instruction.percent });
    case "DeliverPackages":
      return part("package_delivery", {});
    case "FetchPackages":
      return part("package_retrieval", { text: instruction.address });
    case "Other":
      return { id: instruction.id, data: instruction.data };
  }
};

const threshold = (comparison: Comparison, value: number) => ({
  operator: comparisons.indexOf(comparison),
  threshold: `${value}`,
});

const encodeCondition = (condition: Condition) => {
  switch (condition._tag) {
    case "Delay":
      return part("delay", { value: condition.value, time_unit: timeUnits.indexOf(condition.unit) });
    case "Idle":
      return part("idle", { value: condition.value, time_unit: timeUnits.indexOf(condition.unit) });
    case "TimeOfDay":
      return part("time_of_day", {
        hour: condition.hour,
        minute: condition.minute,
        rotation: Math.max(0, intervals.indexOf(condition.every)),
      });
    case "ItemThreshold":
      return part("item_threshold", {
        ...threshold(condition.comparison, condition.threshold),
        measure: condition.measure === "stacks" ? 1 : 0,
        item: itemTable(condition.item),
      });
    case "FluidThreshold":
      return part("fluid_threshold", {
        ...threshold(condition.comparison, condition.threshold),
        measure: 0,
        bucket: itemTable(condition.bucket),
      });
    case "RedstoneLink":
      return part("redstone_link", {
        inverted: condition.powered ? 0 : 1,
        frequency: [itemTable(condition.frequency[0]), itemTable(condition.frequency[1])],
      });
    case "PlayerCount":
      return part("player_count", { count: condition.count, exact: condition.exact ? 1 : 0 });
    case "Powered":
      return part("powered", {});
    case "Unloaded":
      return part("unloaded", {});
    case "Other":
      return { id: condition.id, data: condition.data };
  }
};

const encodeEntry = (entry: ScheduleEntry) => {
  const conditions = (entry.conditions ?? []).filter((group) => group.length > 0);

  return conditions.length === 0
    ? { instruction: encodeInstruction(entry.instruction) }
    : {
        instruction: encodeInstruction(entry.instruction),
        conditions: conditions.map((group) => group.map(encodeCondition)),
      };
};

/** A schedule as `setSchedule` takes it; Create turns the keys back into its NBT's. */
export const encodeSchedule = (schedule: TrainSchedule) => ({
  entries: schedule.entries.map(encodeEntry),
  cyclic: schedule.cyclic,
});
