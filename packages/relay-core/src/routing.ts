import {
  AgentMessageJson,
  asciiJson,
  DevEnvelopeJson,
  DevInboundJson,
  DevMessageJson,
} from "@cc-effect/protocol";
import type { AgentMessage, ComputerId, DevInbound } from "@cc-effect/protocol";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { MalformedFrame } from "./peer.ts";
import type { Outbound } from "./peer.ts";

const encodeDevInbound = Schema.encodeEffect(DevInboundJson);
const encodeDevMessage = Schema.encodeEffect(DevMessageJson);

const toDev = (inbound: DevInbound) =>
  encodeDevInbound(inbound).pipe(Effect.map((frame) => ({ to: { role: "dev" }, frame }) satisfies Outbound));

/**
 * dev -> agents. Unwraps the envelope and fans the inner message out to the
 * addressed agents (or all connected agents when `to` is omitted).
 */
export const routeFromDev = Effect.fn("routeFromDev")(function* (
  raw: string,
  connectedAgents: ReadonlyArray<ComputerId>,
) {
  const envelope = yield* Schema.decodeEffect(DevEnvelopeJson)(raw).pipe(
    Effect.mapError((cause) => new MalformedFrame({ from: { role: "dev" }, cause })),
  );

  const targets =
    envelope.to === undefined
      ? connectedAgents
      : connectedAgents.filter((id) => envelope.to?.includes(id) === true);

  const frame = asciiJson(yield* encodeDevMessage(envelope.message).pipe(Effect.orDie));

  return targets.map((id) => ({ to: { role: "agent", id }, frame }) satisfies Outbound);
});

/**
 * agent -> dev. Validates the agent's message and stamps `from` with the id
 * the relay assigned at connect time (agents can't spoof each other).
 */
export const routeFromAgent = Effect.fn("routeFromAgent")(function* (id: ComputerId, raw: string) {
  const message: AgentMessage = yield* Schema.decodeEffect(AgentMessageJson)(raw).pipe(
    Effect.mapError((cause) => new MalformedFrame({ from: { role: "agent", id }, cause })),
  );

  return yield* toDev({ from: id, message }).pipe(Effect.orDie);
});

export const agentJoined = (id: ComputerId) =>
  toDev({ from: null, message: { _tag: "AgentJoined", id } }).pipe(Effect.orDie);

export const agentLeft = (id: ComputerId) =>
  toDev({ from: null, message: { _tag: "AgentLeft", id } }).pipe(Effect.orDie);

/** Tells the dev side that a frame was dropped, so a broken agent or CLI is not silently ignored. */
export const rejected = (error: MalformedFrame) =>
  toDev({
    from: null,
    message: {
      _tag: "Rejected",
      id: error.from.role === "agent" ? error.from.id : null,
      reason: (error.cause instanceof Error ? error.cause.message : String(error.cause)).slice(0, 500),
    },
  }).pipe(Effect.orDie);
