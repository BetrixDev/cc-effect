export type LuaValue = undefined | boolean | number | string | LuaRecord;

export interface LuaRecord {
  readonly [key: string]: LuaValue;
}

export const isRecord = (value: LuaValue): value is LuaRecord => typeof value === "object";

const numberEntries = (record: LuaRecord) => {
  const result: Array<readonly [number, LuaValue]> = [];

  for (const [key, value] of pairs(record)) {
    if (typeof key === "number") {
      result.push([key, value]);
    }
  }

  return result.toSorted(([a], [b]) => a - b);
};

export const indexed = (value: LuaValue): ReadonlyArray<readonly [index: number, value: LuaValue]> =>
  isRecord(value) ? numberEntries(value) : [];

export const keysOf = (value: LuaValue): ReadonlyArray<string> => {
  const result: Array<string> = [];

  if (isRecord(value)) {
    for (const [key] of pairs(value)) {
      if (typeof key === "string") {
        result.push(key);
      }
    }
  }

  return result.toSorted();
};
