import { Lua } from "@cc-effect/cc";
import * as Option from "effect/Option";

/** The field `key` of a table AP returned, decoded; `None` if it is missing or isn't what `decode` expects. */
export const opt = <A>(raw: Lua.LuaRecord, key: string, decode: Lua.Decoder<A>): Option.Option<A> =>
  decode(raw[key]);

/** A table's tags: AP gives them as a list of `<registry>/<tag>` strings. */
export const tagsOf = (raw: Lua.LuaRecord) => Option.getOrElse(Lua.strings(raw["tags"]), () => []);
