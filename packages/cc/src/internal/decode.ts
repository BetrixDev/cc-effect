import * as Option from "effect/Option";
import { indexed, isRecord } from "./lua.ts";
import type { LuaRecord, LuaValue } from "./lua.ts";

export const number = (value: LuaValue) => (typeof value === "number" ? Option.some(value) : Option.none());

export const string = (value: LuaValue) => (typeof value === "string" ? Option.some(value) : Option.none());

export const boolean = (value: LuaValue) => (typeof value === "boolean" ? Option.some(value) : Option.none());

export const record = (value: LuaValue): Option.Option<LuaRecord> =>
  isRecord(value) ? Option.some(value) : Option.none();

export const strings = (value: LuaValue): Option.Option<ReadonlyArray<string>> =>
  isRecord(value)
    ? Option.some(indexed(value).flatMap(([, item]) => (typeof item === "string" ? [item] : [])))
    : Option.none();

export const optional =
  <A>(decode: (value: LuaValue) => Option.Option<A>) =>
  (value: LuaValue): Option.Option<Option.Option<A>> =>
    value === undefined ? Option.some(Option.none()) : Option.map(decode(value), Option.some);
