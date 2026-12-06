import * as Cloudflare from "@alchemy.run/cloudflare";
import { CLOSE_REPLACED, CLOSE_SESSION_DELETED, ComputerId, PROTOCOL_HEADER } from "@cc-effect/protocol";
import {
  AGENT_RATE,
  agentJoined,
  agentLeft,
  DEV_RATE,
  devProtocolProblem,
  MAX_AGENTS_PER_SESSION,
  rejected,
  routeFromAgent,
  routeFromDev,
  secretsEqual,
  SESSION_IDLE_TTL_MS,
  takeToken,
  throttled,
} from "@cc-effect/relay-core";
import type { Outbound, PeerRole, ThrottleState } from "@cc-effect/relay-core";
import * as Clock from "effect/Clock";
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

const ignoringClosedPeer = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.asVoid(Effect.exit(effect));

const decodeText = (message: string | Uint8Array) =>
  typeof message === "string" ? message : new TextDecoder().decode(message);

const bearer = (header: string | undefined) =>
  header?.startsWith("Bearer ") === true ? header.slice("Bearer ".length) : "";

const tagOf = (peer: PeerRole) => (peer.role === "dev" ? "dev" : `${AGENT_TAG_PREFIX}${peer.id}`);

/**
 * One Durable Object per dev session: holds the dev socket and every agent socket and forwards frames
 * between them. Routing state lives in hibernation tags (`dev`, `agent`, `agent:<id>`), so the object
 * can be evicted between messages. Throttle buckets live in memory: an evicted object was idle, so
 * starting its buckets full again is correct.
 *
 * Storage holds the credentials and `lastSeen`; an alarm deletes the session once nothing has
 * connected for `SESSION_IDLE_TTL_MS`.
 */
export default class Session extends Cloudflare.DurableObject<Session>()(
  "Session",
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;

    const credentials = () => state.storage.get<SessionCredentials>("credentials");

    const peerOf = Effect.fn(function* (socket: Cloudflare.WebSocket) {
      const tags = yield* state.getTags(socket.ws);
      const tag = tags.find((t) => t.startsWith(AGENT_TAG_PREFIX));

      return tag === undefined
        ? ({ role: "dev" } satisfies PeerRole)
        : ({
            role: "agent",
            id: ComputerId.make(Number(tag.slice(AGENT_TAG_PREFIX.length))),
          } satisfies PeerRole);
    });

    const connectedAgents = Effect.gen(function* () {
      const sockets = yield* state.getWebSockets("agent");
      const peers = yield* Effect.forEach(sockets, peerOf);

      return peers.flatMap((peer) => (peer.role === "agent" ? [peer.id] : []));
    });

    const deliver = Effect.fn(function* (outbound: Outbound) {
      for (const socket of yield* state.getWebSockets(tagOf(outbound.to))) {
        yield* ignoringClosedPeer(socket.send(outbound.frame));
      }
    });

    const touch = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;

      yield* state.storage.put("lastSeen", now);

      yield* state.storage.setAlarm(now + SESSION_IDLE_TTL_MS);
    });

    const closeAll = Effect.fn(function* (code: number, reason: string) {
      for (const socket of yield* state.getWebSockets()) {
        yield* ignoringClosedPeer(socket.close(code, reason));
      }
    });

    const closeAllTagged = Effect.fn(function* (tag: string) {
      for (const old of yield* state.getWebSockets(tag)) {
        yield* ignoringClosedPeer(old.close(CLOSE_REPLACED, "replaced"));
      }
    });

    const remove = Effect.gen(function* () {
      yield* closeAll(CLOSE_SESSION_DELETED, "session deleted");

      yield* state.storage.deleteAlarm();

      yield* state.storage.deleteAll();
    });

    // oxlint-disable-next-line effecttsgo/return-effect-in-gen
    return Effect.sync(() => {
      const buckets = new Map<string, ThrottleState>();

      const admit = Effect.fn(function* (peer: PeerRole) {
        const now = yield* Clock.currentTimeMillis;
        const key = tagOf(peer);
        const [verdict, next] = takeToken(buckets.get(key), peer.role === "dev" ? DEV_RATE : AGENT_RATE, now);

        buckets.set(key, next);

        if (verdict === "dropAndNotify") {
          yield* Effect.logWarning("throttled a socket", { peer: peer.role });

          yield* deliver(yield* throttled(peer));
        }

        return verdict === "allow";
      });

      return {
        init: (creds: SessionCredentials) =>
          state.storage.put("credentials", creds).pipe(Effect.andThen(touch)),

        verifyAgentSecret: (secret: string) =>
          credentials().pipe(Effect.map((c) => c !== undefined && secretsEqual(c.agentSecret, secret))),

        verifyDevToken: (token: string) =>
          credentials().pipe(Effect.map((c) => c !== undefined && secretsEqual(c.devToken, token))),

        deleteSession: Effect.fn(function* (token: string) {
          const creds = yield* credentials();

          if (creds === undefined || !secretsEqual(creds.devToken, token)) {
            return false;
          }

          yield* remove;

          return true;
        }),

        alarm: () =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            const lastSeen = (yield* state.storage.get<number>("lastSeen")) ?? 0;
            const open = yield* state.getWebSockets();

            if (open.length > 0) {
              return yield* state.storage.setAlarm(now + SESSION_IDLE_TTL_MS);
            }

            if (now - lastSeen < SESSION_IDLE_TTL_MS) {
              return yield* state.storage.setAlarm(lastSeen + SESSION_IDLE_TTL_MS);
            }

            yield* Effect.log("deleted an idle session");

            yield* remove;
          }),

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

            const problem = devProtocolProblem(request.headers[PROTOCOL_HEADER]);

            if (Option.isSome(problem)) {
              return HttpServerResponse.text(problem.value, { status: 426 });
            }

            yield* closeAllTagged("dev");

            yield* touch;

            const [response] = yield* Cloudflare.upgrade({ tags: ["dev"] });

            return response;
          }

          const computerId = Number(url.searchParams.get("id"));

          if (!secretsEqual(creds.agentSecret, token) || !Number.isInteger(computerId)) {
            return HttpServerResponse.text("forbidden", { status: 403 });
          }

          const id = ComputerId.make(computerId);
          const tag = tagOf({ role: "agent", id });
          const others = (yield* connectedAgents).filter((other) => other !== id);

          if (others.length >= MAX_AGENTS_PER_SESSION) {
            return HttpServerResponse.text(
              `this session already has ${MAX_AGENTS_PER_SESSION} computers connected`,
              { status: 429 },
            );
          }

          yield* closeAllTagged(tag);

          yield* touch;

          const [response] = yield* Cloudflare.upgrade({ tags: ["agent", tag] });

          yield* deliver(yield* agentJoined(id));

          return response;
        }),

        webSocketMessage: Effect.fn(
          function* (socket: Cloudflare.WebSocket, message: string | Uint8Array) {
            const peer = yield* peerOf(socket);

            if (!(yield* admit(peer))) {
              return;
            }

            const raw = decodeText(message);

            const outbound =
              peer.role === "agent"
                ? [yield* routeFromAgent(peer.id, raw)]
                : yield* routeFromDev(raw, yield* connectedAgents);

            yield* Effect.forEach(outbound, deliver, { discard: true });
          },
          Effect.catchTag("MalformedFrame", (error) =>
            Effect.logWarning("dropped malformed frame", { from: error.from.role }).pipe(
              Effect.andThen(rejected(error)),
              Effect.flatMap(deliver),
            ),
          ),
        ),

        webSocketClose: Effect.fn(function* (socket: Cloudflare.WebSocket, code: number, reason: string) {
          const peer = yield* peerOf(socket);

          if (peer.role === "agent") {
            yield* deliver(yield* agentLeft(peer.id));
          }

          yield* ignoringClosedPeer(socket.close(code, reason));
        }),
      };
    });
  }),
) {}
