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

/**
 * A Lua value as compact text, for messages: `textutils.serialise`, allowing a table that appears
 * more than once (CC hands the same Java object over as the same table), and falling back to
 * `tostring` for what can't be serialised (functions).
 */
export const show = (value: LuaValue): string => {
  const [ok, text] = pcall(() => textutils.serialise(value, { compact: true, allow_repetitions: true }));

  return ok ? String(text) : tostring(value);
};
