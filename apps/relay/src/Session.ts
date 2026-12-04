import * as Cloudflare from "@alchemy.run/cloudflare";
import { ComputerId } from "@cc-effect/protocol";
import {
  agentJoined,
  agentLeft,
  rejected,
  routeFromAgent,
  routeFromDev,
  secretsEqual,
} from "@cc-effect/relay-core";
import type { Outbound } from "@cc-effect/relay-core";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";

/** Per-session secrets, stored in the Durable Object. */
export interface SessionCredentials {
  readonly devToken: string;
  readonly agentSecret: string;
}

const AGENT_TAG_PREFIX = "agent:";

/**
 * Runs a send or close on one socket, ignoring its failure. A peer that went away without answering
 * a close (a killed CLI, a computer that shut down) leaves its socket closing but still listed, and
 * `send` on it throws; that must not fail the request or frame being handled for someone else.
 */
const bestEffort = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.asVoid(Effect.exit(effect));

const decodeText = (message: string | Uint8Array) =>
  typeof message === "string" ? message : new TextDecoder().decode(message);

const bearer = (header: string | undefined) =>
  header?.startsWith("Bearer ") === true ? header.slice("Bearer ".length) : "";

/**
 * One Durable Object per dev session: holds the dev socket and every agent socket and forwards frames
 * between them. Routing state lives in hibernation tags (`dev`, `agent`, `agent:<id>`), so the object
 * can be evicted between messages.
 */
export default class Session extends Cloudflare.DurableObject<Session>()(
  "Session",
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;

    const credentials = () => state.storage.get<SessionCredentials>("credentials");

    const agentIdOf = Effect.fn(function* (socket: Cloudflare.WebSocket) {
      const tags = yield* state.getTags(socket.ws);
      const tag = tags.find((t) => t.startsWith(AGENT_TAG_PREFIX));

      return tag === undefined
        ? Option.none()
        : Option.some(ComputerId.make(Number(tag.slice(AGENT_TAG_PREFIX.length))));
    });

    const connectedAgents = Effect.gen(function* () {
      const sockets = yield* state.getWebSockets("agent");
      const ids = yield* Effect.forEach(sockets, agentIdOf);

      return ids.flatMap((id) => (Option.isSome(id) ? [id.value] : []));
    });

    const deliver = Effect.fn(function* (outbound: Outbound) {
      const tag = outbound.to.role === "dev" ? "dev" : `${AGENT_TAG_PREFIX}${outbound.to.id}`;

      for (const socket of yield* state.getWebSockets(tag)) {
        yield* bestEffort(socket.send(outbound.frame));
      }
    });

    // oxlint-disable-next-line effecttsgo/return-effect-in-gen
    return Effect.succeed({
      init: (creds: SessionCredentials) => state.storage.put("credentials", creds),

      verifyAgentSecret: (secret: string) =>
        credentials().pipe(Effect.map((c) => c !== undefined && secretsEqual(c.agentSecret, secret))),

      verifyDevToken: (token: string) =>
        credentials().pipe(Effect.map((c) => c !== undefined && secretsEqual(c.devToken, token))),

      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const creds = yield* credentials();

        if (creds === undefined) {
          return HttpServerResponse.text("unknown session", { status: 404 });
        }

        const url = new URL(request.url, "http://relay");
        const token = bearer(request.headers["authorization"]);

        if (url.pathname.startsWith("/ws/dev/")) {
          if (!secretsEqual(creds.devToken, token)) {
            return HttpServerResponse.text("forbidden", { status: 403 });
          }

          for (const old of yield* state.getWebSockets("dev")) {
            yield* bestEffort(old.close(4000, "replaced"));
          }

          const [response] = yield* Cloudflare.upgrade({ tags: ["dev"] });

          return response;
        }

        const computerId = Number(url.searchParams.get("id"));

        if (!secretsEqual(creds.agentSecret, token) || !Number.isInteger(computerId)) {
          return HttpServerResponse.text("forbidden", { status: 403 });
        }

        const id = ComputerId.make(computerId);

        for (const old of yield* state.getWebSockets(`${AGENT_TAG_PREFIX}${id}`)) {
          yield* bestEffort(old.close(4000, "replaced"));
        }

        const [response] = yield* Cloudflare.upgrade({ tags: ["agent", `${AGENT_TAG_PREFIX}${id}`] });

        yield* deliver(yield* agentJoined(id));

        return response;
      }),

      webSocketMessage: Effect.fn(
        function* (socket: Cloudflare.WebSocket, message: string | Uint8Array) {
          const raw = decodeText(message);
          const agentId = yield* agentIdOf(socket);

          const outbound = Option.isSome(agentId)
            ? [yield* routeFromAgent(agentId.value, raw)]
            : yield* routeFromDev(raw, yield* connectedAgents);

          yield* Effect.forEach(outbound, deliver, { discard: true });
        },
        Effect.catchTag("MalformedFrame", (error) =>
          Effect.logWarning("dropped malformed frame", error).pipe(
            Effect.andThen(rejected(error)),
            Effect.flatMap(deliver),
          ),
        ),
      ),

      webSocketClose: Effect.fn(function* (socket: Cloudflare.WebSocket, code: number, reason: string) {
        const agentId = yield* agentIdOf(socket);

        if (Option.isSome(agentId)) {
          yield* deliver(yield* agentLeft(agentId.value));
        }

        yield* bestEffort(socket.close(code, reason));
      }),
    });
  }),
) {}
