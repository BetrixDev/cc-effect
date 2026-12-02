import * as Schema from "effect/Schema";

import { AgentMessage } from "./agent-to-dev.ts";
import { DevMessage } from "./dev-to-agent.ts";
import { ComputerId } from "./ids.ts";

const AgentJoined = Schema.TaggedStruct("AgentJoined", { id: ComputerId });

const AgentLeft = Schema.TaggedStruct("AgentLeft", { id: ComputerId });

const Rejected = Schema.TaggedStruct("Rejected", {
  id: Schema.NullOr(ComputerId),
  reason: Schema.String,
});

const RelayMessage = Schema.Union([AgentJoined, AgentLeft, Rejected]);

/** Frame sent by the dev CLI; omitting `to` broadcasts to every agent in the session. */
export const DevEnvelope = Schema.Struct({
  to: Schema.optionalKey(Schema.Array(ComputerId)),
  message: DevMessage,
});

export type DevEnvelope = typeof DevEnvelope.Type;

/** Frame received by the dev CLI; the relay stamps `from`, it is never trusted from the agent. */
export const DevInbound = Schema.Struct({
  from: Schema.NullOr(ComputerId),
  message: Schema.Union([AgentMessage, RelayMessage]),
});

export type DevInbound = typeof DevInbound.Type;

/** `DevEnvelope` as a JSON string. */
export const DevEnvelopeJson = Schema.fromJsonString(DevEnvelope);

/** `DevInbound` as a JSON string. */
export const DevInboundJson = Schema.fromJsonString(DevInbound);
