import * as Cloudflare from "@alchemy.run/cloudflare";
import { renderAgent } from "@cc-effect/agent";
import { PROTOCOL_HEADER, PROTOCOL_VERSION, SessionId } from "@cc-effect/protocol";
import type { CreateSessionResponse } from "@cc-effect/protocol";
import {
  devProtocolProblem,
  generateSecret,
  generateSessionId,
  MIN_DEV_PROTOCOL,
} from "@cc-effect/relay-core";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Option from "effect/Option";

import Session from "./Session.ts";

const SESSIONS_PER_MINUTE = 20;

/** Custom domain per Alchemy stage (`stages/*.env`); other stages (`dev_*`, `live_*`) get workers.dev only. */
export const RELAY_DOMAINS = new Map([
  ["prod", "relay.cc-effect.com"],
  ["staging", "relay-staging.cc-effect.com"],
]);

const props = Effect.gen(function* () {
  const stage = yield* Config.String("ALCHEMY_STAGE").pipe(Config.withDefault(""));

  return {
    main: import.meta.url,
    build: { input: { moduleTypes: { ".lua": "text" as const } } },
    observability: { enabled: true, logs: { enabled: true, invocationLogs: false } },
    domain: RELAY_DOMAINS.get(stage) ?? null,
  };
});

const bearer = (header: string | undefined) => header?.replace(/^Bearer /u, "") ?? "";

/**
 * Relay Worker: HTTP routing in front of the Session Durable Objects.
 * `POST /sessions`, `GET|DELETE /sessions/:session` (dev token), `GET /s/:session/:agentSecret` (agent.lua),
 * `GET /ws/dev/:session`, `GET /ws/agent/:session?id=N`, `GET /health`.
 * Dev requests carry `cc-effect-protocol`; a CLI the relay cannot serve gets a 426 that says why.
 */
export default class Relay extends Cloudflare.Worker<Relay>()(
  "Relay",
  props,
  Effect.gen(function* () {
    const sessions = yield* Session;

    const sessionLimit = yield* Cloudflare.RateLimit("SESSION_LIMIT", {
      namespaceId: 4318,
      simple: { limit: SESSIONS_PER_MINUTE, period: 60 },
    });

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const url = new URL(request.originalUrl, "http://relay");
        const [, first = "", second = "", third = ""] = url.pathname.split("/");
        const { origin } = url;

        if (request.method === "GET" && first === "health") {
          return yield* HttpServerResponse.json({
            ok: true,
            protocol: { min: MIN_DEV_PROTOCOL, max: PROTOCOL_VERSION },
          });
        }

        if (first === "sessions") {
          const problem = devProtocolProblem(request.headers[PROTOCOL_HEADER]);

          if (Option.isSome(problem)) {
            return HttpServerResponse.text(problem.value, { status: 426 });
          }
        }

        if (request.method === "POST" && first === "sessions" && second === "") {
          const ip = request.headers["cf-connecting-ip"] ?? "unknown";

          const { success } = yield* sessionLimit.limit({ key: ip }).pipe(
            Effect.tapError((error) => Effect.logWarning("session rate limit unavailable", error.message)),
            Effect.orElseSucceed(() => ({ success: true })),
          );

          if (!success) {
            return HttpServerResponse.text(
              "too many new sessions from this address; reuse the saved one or wait a minute",
              { status: 429 },
            );
          }

          const sessionId = SessionId.make(yield* generateSessionId);
          const devToken = yield* generateSecret;
          const agentSecret = yield* generateSecret;

          yield* sessions.getByName(sessionId).init({ devToken, agentSecret });

          const body: CreateSessionResponse = {
            sessionId,
            devToken,
            agentSecret,
            installUrl: `${origin}/s/${sessionId}/${agentSecret}`,
          };

          return yield* HttpServerResponse.json(body);
        }

        if (first === "sessions" && second !== "" && third === "") {
          const token = bearer(request.headers["authorization"]);

          if (request.method === "GET") {
            const ok = yield* sessions.getByName(second).verifyDevToken(token);

            return HttpServerResponse.empty({ status: ok ? 204 : 404 });
          }

          if (request.method === "DELETE") {
            const ok = yield* sessions.getByName(second).deleteSession(token);

            return HttpServerResponse.empty({ status: ok ? 204 : 404 });
          }
        }

        if (request.method === "GET" && first === "s" && second !== "" && third !== "") {
          const ok = yield* sessions.getByName(second).verifyAgentSecret(third);

          if (!ok) {
            return HttpServerResponse.text("not found", { status: 404 });
          }

          const lua = renderAgent({
            relayWsUrl: `${origin.replace(/^http/u, "ws")}/ws/agent/${second}`,
            agentSecret: third,
            installUrl: `${origin}/s/${second}/${third}`,
          });

          return HttpServerResponse.text(lua, { contentType: "text/x-lua" });
        }

        if (first === "ws" && (second === "dev" || second === "agent") && third !== "") {
          return yield* sessions.getByName(third).fetch(request);
        }

        return HttpServerResponse.text("cc-effect relay", { status: 404 });
      }).pipe(Effect.orDie),
    };
  }).pipe(Effect.provide(Cloudflare.Workers.RateLimitBinding)),
) {}
