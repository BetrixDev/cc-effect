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

import { CC_MAX_FRAME_BYTES, MAX_INBOUND_FRAME_BYTES } from "./limits.ts";
import { MalformedFrame } from "./peer.ts";
import type { Outbound, PeerRole } from "./peer.ts";

const encodeDevInbound = Schema.encodeEffect(DevInboundJson);
const encodeDevMessage = Schema.encodeEffect(DevMessageJson);

const kib = (chars: number) => `${Math.ceil(chars / 1024)} KiB`;

const withinInboundLimit = (from: PeerRole, raw: string) =>
  raw.length <= MAX_INBOUND_FRAME_BYTES
    ? Effect.void
    : Effect.fail(
        new MalformedFrame({
          from,
          cause: new Error(
            `frame of ${kib(raw.length)} is over the relay's ${kib(MAX_INBOUND_FRAME_BYTES)} limit`,
          ),
        }),
      );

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
  yield* withinInboundLimit({ role: "dev" }, raw);

  const envelope = yield* Schema.decodeEffect(DevEnvelopeJson)(raw).pipe(
    Effect.mapError((cause) => new MalformedFrame({ from: { role: "dev" }, cause })),
  );

  const targets =
    envelope.to === undefined
      ? connectedAgents
      : connectedAgents.filter((id) => envelope.to?.includes(id) === true);

  const frame = asciiJson(yield* encodeDevMessage(envelope.message).pipe(Effect.orDie));

  if (frame.length > CC_MAX_FRAME_BYTES) {
    return yield* new MalformedFrame({
      from: { role: "dev" },
      cause: new Error(
        `${envelope.message._tag} is ${kib(frame.length)} once escaped for CC, over its ${kib(CC_MAX_FRAME_BYTES)} websocket limit`,
      ),
    });
  }

  return targets.map((id) => ({ to: { role: "agent", id }, frame }) satisfies Outbound);
});

/**
 * agent -> dev. Validates the agent's message and stamps `from` with the id
 * the relay assigned at connect time (agents can't spoof each other).
 */
export const routeFromAgent = Effect.fn("routeFromAgent")(function* (id: ComputerId, raw: string) {
  yield* withinInboundLimit({ role: "agent", id }, raw);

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

/** Tells the dev side that the relay is dropping frames from a socket that sends faster than its rate. */
export const throttled = (from: PeerRole) =>
  toDev({
    from: null,
    message: {
      _tag: "Rejected",
      id: from.role === "agent" ? from.id : null,
      reason:
        from.role === "agent"
          ? "sending too fast (a print loop?); the relay is dropping its messages"
          : "this CLI is sending too fast; the relay is dropping its frames",
    },
  }).pipe(Effect.orDie);
