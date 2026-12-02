import * as Schema from "effect/Schema";

import { ComputerId, ComputerKind } from "./ids.ts";

const Hello = Schema.TaggedStruct("Hello", {
  protocol: Schema.Int,
  id: ComputerId,
  label: Schema.NullOr(Schema.String),
  kind: ComputerKind,
  manifest: Schema.Record(Schema.String, Schema.String),
});

const Log = Schema.TaggedStruct("Log", {
  level: Schema.Literals(["debug", "info", "warn", "error"]),
  text: Schema.String,
  ts: Schema.Finite,
});

const ProgramError = Schema.TaggedStruct("ProgramError", {
  text: Schema.String,
  traceback: Schema.NullOr(Schema.String),
});

const ProgramExited = Schema.TaggedStruct("ProgramExited", { ok: Schema.Boolean });

const EvalResult = Schema.TaggedStruct("EvalResult", {
  reqId: Schema.String,
  ok: Schema.Boolean,
  value: Schema.String,
});

/** Everything an agent sends to the dev CLI. */
export const AgentMessage = Schema.Union([Hello, Log, ProgramError, ProgramExited, EvalResult]);

export type AgentMessage = typeof AgentMessage.Type;

/** `AgentMessage` as a JSON string (one websocket frame). */
export const AgentMessageJson = Schema.fromJsonString(AgentMessage);
