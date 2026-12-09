import type { FilterValue, StockFilter } from "../logistics/StockTicker.ts";
import type { LuaArgument } from "./call.ts";

const encodeValue = (value: FilterValue): LuaArgument =>
  typeof value === "object" && (value._op === "any" || value._op === "all")
    ? { _op: value._op, value: value.value.map(encodeValue) }
    : typeof value === "object" && value._op === "not"
      ? { _op: "not", value: encodeValue(value.value) }
      : value;

const namespaced = (name: FilterValue) =>
  typeof name === "string" && !name.includes(":") ? `minecraft:${name}` : name;

/** A filter as Create's `requestFiltered` reads it. */
export const encodeFilter = (filter: StockFilter): { readonly [field: string]: LuaArgument } => {
  const table: { [field: string]: LuaArgument } = filter.fields === undefined ? {} : { ...filter.fields };

  if (filter.name !== undefined) {
    table["name"] = encodeValue(namespaced(filter.name));
  }

  if (filter.displayName !== undefined) {
    table["displayName"] = encodeValue(filter.displayName);
  }

  if (filter.count !== undefined) {
    table["count"] = encodeValue(filter.count);
  }

  if (filter.limit !== undefined) {
    table["_requestCount"] = filter.limit;
  }

  if (filter.tags !== undefined) {
    table["tags"] = Object.fromEntries(filter.tags.map((tag) => [tag, true]));
  }

  return table;
};
