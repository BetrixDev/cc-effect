import type { ComputerId } from "@cc-effect/protocol";
import * as Data from "effect/Data";

/** Who is on the other end of a socket. Hosts persist it per socket (e.g. as Durable Object socket tags). */
export type PeerRole = { readonly role: "dev" } | { readonly role: "agent"; readonly id: ComputerId };

/** A frame the host must write to a socket. */
export interface Outbound {
  readonly to: PeerRole;
  readonly frame: string;
}

/** A websocket frame that failed to decode against the protocol schema. */
export class MalformedFrame extends Data.TaggedError("MalformedFrame")<{
  readonly from: PeerRole;
  readonly cause: unknown;
}> {}
