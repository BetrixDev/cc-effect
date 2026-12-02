import * as Cloudflare from "@alchemy.run/cloudflare";
import { renderAgent } from "@cc-effect/agent";
import { SessionId } from "@cc-effect/protocol";
import type { CreateSessionResponse } from "@cc-effect/protocol";
import { generateSecret, generateSessionId } from "@cc-effect/relay-core";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import Session from "./Session.ts";

/**
 * Relay Worker: HTTP routing in front of the Session Durable Objects.
 * `POST /sessions`, `GET /sessions/:session` (dev token check), `GET /s/:session/:agentSecret` (agent.lua), `GET /ws/dev/:session`, `GET /ws/agent/:session?id=N`.
 */
export default class Relay extends Cloudflare.Worker<Relay>()(
  "Relay",
  { main: import.meta.url, build: { input: { moduleTypes: { ".lua": "text" } } } },
  Effect.gen(function* () {
    const sessions = yield* Session;

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const url = new URL(request.url, "http://relay");
        const [, first = "", second = "", third = ""] = url.pathname.split("/");

        const origin =
          request.headers["host"] === undefined ? url.origin : `https://${request.headers["host"]}`;

        if (request.method === "POST" && first === "sessions") {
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

        if (request.method === "GET" && first === "sessions" && second !== "") {
          const token = request.headers["authorization"]?.replace(/^Bearer /u, "") ?? "";
          const ok = yield* sessions.getByName(second).verifyDevToken(token);

          return HttpServerResponse.empty({ status: ok ? 204 : 404 });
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
  }),
) {}
