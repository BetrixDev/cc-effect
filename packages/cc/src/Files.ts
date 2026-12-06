import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { LuaValue } from "./internal/lua.ts";

/** A file couldn't be read or written: `message` is CC's reason (out of space, read-only, ...). */
export class FileError extends Data.TaggedError("FileError")<{
  readonly path: string;
  readonly operation: "read" | "write" | "remove";
  readonly message: string;
}> {}

const failure = (path: string, operation: FileError["operation"]) => (error: unknown) =>
  new FileError({ path, operation, message: typeof error === "string" ? error : String(error) });

const pending = (path: string) => `${path}.new`;

const isSaved = (value: unknown): value is LuaValue =>
  (typeof value === "object" && value !== null) ||
  typeof value === "string" ||
  typeof value === "number" ||
  typeof value === "boolean";

const readFile = (path: string) => {
  const [handle, reason] = fs.open(path, "r");

  if (handle === undefined) {
    error(reason ?? `can't open ${path}`, 0);
  }

  const text = handle.readAll() ?? "";

  handle.close();

  return text;
};

const writeFile = (path: string, text: string) => {
  const [handle, reason] = fs.open(path, "w");

  if (handle === undefined) {
    error(reason ?? `can't open ${path}`, 0);
  }

  handle.write(text);

  handle.close();
};

/**
 * The text of the file at `path`, or `None` if there is none. A write that a reboot cut short is
 * recovered: see `writeText`.
 */
export const readText = (path: string): Effect.Effect<Option.Option<string>, FileError> =>
  Effect.try({
    try: () => {
      if (fs.exists(path) && !fs.isDir(path)) {
        return Option.some(readFile(path));
      }

      return fs.exists(pending(path)) ? Option.some(readFile(pending(path))) : Option.none();
    },
    catch: failure(path, "read"),
  });

/**
 * Replaces the file at `path` with `text`, making its directory if needed. The text goes to
 * `<path>.new` first and is then moved over the old file, so a reboot mid-write leaves the old file
 * or the new one, never half of it.
 */
export const writeText = (path: string, text: string): Effect.Effect<void, FileError> =>
  Effect.try({
    try: () => {
      writeFile(pending(path), text);

      if (fs.exists(path)) {
        fs.delete(path);
      }

      fs.move(pending(path), path);
    },
    catch: failure(path, "write"),
  });

/** Deletes the file (or directory) at `path`; nothing happens if there is none. */
export const remove = (path: string): Effect.Effect<void, FileError> =>
  Effect.try({
    try: () => {
      for (const each of [path, pending(path)]) {
        if (fs.exists(each)) {
          fs.delete(each);
        }
      }
    },
    catch: failure(path, "remove"),
  });

/**
 * The Lua value saved at `path` with `writeValue` (or written by hand as a Lua table literal), or
 * `None` if there is no file or it doesn't parse. Decode it with the `Lua` decoders.
 */
export const readValue = (path: string): Effect.Effect<Option.Option<LuaValue>, FileError> =>
  Effect.map(
    readText(path),
    Option.flatMap((text) => {
      const value: unknown = textutils.unserialise(text);

      return isSaved(value) ? Option.some(value) : Option.none();
    }),
  );

/** Saves `value` (tables of strings, numbers and booleans) at `path` as a readable Lua table. */
export const writeValue = (path: string, value: unknown): Effect.Effect<void, FileError> =>
  Effect.suspend(() => writeText(path, textutils.serialise(value)));
