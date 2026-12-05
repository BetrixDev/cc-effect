import * as Option from "effect/Option";
import { indexed, isRecord } from "./lua.ts";
import type { LuaValue } from "./lua.ts";

/** Reads a Lua value as an `A`, or `None` when it isn't one. */
export type Decoder<A> = (value: LuaValue) => Option.Option<A>;

/** The field `key` of a table, decoded. */
export const field =
  <A>(key: string, decode: Decoder<A>): Decoder<A> =>
  (value) =>
    isRecord(value) ? decode(value[key]) : Option.none();

/**
 * Reads fields of `value`: `Option.all({ x: at("x", number), y: at("y", number) })` decodes a
 * table's fields, each by its own decoder.
 */
export const at =
  (value: LuaValue) =>
  <A>(key: string, decode: Decoder<A>): Option.Option<A> =>
    field(key, decode)(value);

/** A Lua list, in index order (holes skipped), every element decoded; `None` if any doesn't. */
export const array =
  <A>(decode: Decoder<A>): Decoder<ReadonlyArray<A>> =>
  (value) =>
    isRecord(value) ? Option.all(indexed(value).map(([, item]) => decode(item))) : Option.none();

/** A table with string keys, every value decoded; `None` if any doesn't. Number keys are ignored. */
export const dict =
  <A>(decode: Decoder<A>): Decoder<Readonly<Record<string, A>>> =>
  (value) => {
    if (!isRecord(value)) {
      return Option.none();
    }

    const entries: Array<readonly [string, A]> = [];

    for (const [key, item] of pairs(value)) {
      if (typeof key === "string") {
        const decoded = decode(item);

        if (Option.isNone(decoded)) {
          return Option.none();
        }

        entries.push([key, decoded.value]);
      }
    }

    return Option.some(Object.fromEntries(entries));
  };

/** Transforms what a decoder gives. */
export const map =
  <A, B>(decode: Decoder<A>, f: (a: A) => B): Decoder<B> =>
  (value) =>
    Option.map(decode(value), f);
