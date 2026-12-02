import * as Schema from "effect/Schema";

const PutFile = Schema.TaggedStruct("PutFile", {
  path: Schema.String,
  hash: Schema.String,
  index: Schema.Int,
  total: Schema.Int,
  chunk: Schema.String,
});

const DeleteFile = Schema.TaggedStruct("DeleteFile", { path: Schema.String });

const Restart = Schema.TaggedStruct("Restart", {
  entry: Schema.String,
  args: Schema.Array(Schema.String),
});

const Stop = Schema.TaggedStruct("Stop", {});

const Eval = Schema.TaggedStruct("Eval", {
  reqId: Schema.String,
  code: Schema.String,
});

/** Everything the dev CLI sends to agents. */
export const DevMessage = Schema.Union([PutFile, DeleteFile, Restart, Stop, Eval]);

export type DevMessage = typeof DevMessage.Type;

/** `DevMessage` as a JSON string (one websocket frame). */
export const DevMessageJson = Schema.fromJsonString(DevMessage);

const escapeChar = (char: string) =>
  Array.from(
    { length: char.length },
    (_, index) => String.raw`\u` + char.charCodeAt(index).toString(16).padStart(4, "0"),
  ).join("");

/**
 * Escapes every non-ASCII character in a JSON frame as `\uXXXX`. Frames to agents must be ASCII:
 * CC strings are bytes, and its JSON decoder rebuilds UTF-8 from the escapes.
 */
export const asciiJson = (json: string) => json.replaceAll(/[\u0080-\u{10ffff}]/gu, escapeChar);
