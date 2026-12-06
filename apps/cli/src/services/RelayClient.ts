import { CreateSessionResponse, SessionId } from "@cc-effect/protocol";
import { generateSecret, generateSessionId } from "@cc-effect/relay-core";
import * as CliError from "effect/cli/CliError";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { devHeaders } from "./RelayDefaults.ts";

export class RelayUnavailable extends Schema.TaggedError<
  RelayUnavailable,
  { readonly brand: unique symbol }
>()("RelayUnavailable", {
  relay: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `could not reach the relay at ${this.relay}; check your connection, or pass --local to run one on this machine`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

/** The relay answered, but refused: an outdated CLI (426), too many new sessions (429), or another error. */
export class RelayRefused extends Schema.TaggedError<RelayRefused, { readonly brand: unique symbol }>()(
  "RelayRefused",
  {
    relay: Schema.String,
    status: Schema.Finite,
    reason: Schema.String,
  },
) {
  override get message() {
    return `the relay at ${this.relay} refused (${this.status}): ${this.reason}`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

/** Where sessions live: a deployed relay at `url`, or the in-process local relay computers reach at `origin`. */
export type RelayTarget = Data.TaggedEnum<{
  Remote: { readonly url: string };
  Local: { readonly origin: string };
}>;

export const RelayTarget = Data.taggedEnum<RelayTarget>();

/** The origin saved with a session: a different one means a new session. */
export const originOf = (target: RelayTarget) =>
  target._tag === "Remote" ? new URL(target.url).origin : new URL(target.origin).origin;

const mintLocal = Effect.fn("RelayClient.mintLocal")(function* (origin: string) {
  const sessionId = SessionId.make(yield* generateSessionId);
  const devToken = yield* generateSecret;
  const agentSecret = yield* generateSecret;

  return {
    sessionId,
    devToken,
    agentSecret,
    installUrl: `${origin}/s/${sessionId}/${agentSecret}`,
  } satisfies CreateSessionResponse;
});

const refuseUnless = (relay: string, ok: ReadonlyArray<number>) =>
  Effect.fn(function* (response: HttpClientResponse.HttpClientResponse) {
    if (ok.includes(response.status)) {
      return response;
    }

    const reason = yield* response.text.pipe(Effect.orElseSucceed(() => ""));

    return yield* new RelayRefused({ relay, status: response.status, reason: reason.slice(0, 300) });
  });

const sessionRequest = (method: "GET" | "DELETE", relay: string, session: CreateSessionResponse) =>
  HttpClientRequest.make(method)(new URL(`/sessions/${session.sessionId}`, relay)).pipe(
    HttpClientRequest.bearerToken(session.devToken),
  );

/** Opens, checks and deletes sessions: over HTTP on a deployed relay, or minted in-process for the local relay. */
export class RelayClient extends Context.Service<RelayClient>()("cc-effect/RelayClient", {
  make: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const call = (relay: string, request: HttpClientRequest.HttpClientRequest) =>
      http
        .execute(request.pipe(HttpClientRequest.setHeaders(devHeaders)))
        .pipe(Effect.mapError((cause) => new RelayUnavailable({ relay, cause })));

    const createSession = Effect.fn("RelayClient.createSession")(function* (target: RelayTarget) {
      if (target._tag === "Local") {
        return yield* mintLocal(originOf(target));
      }

      const response = yield* call(target.url, HttpClientRequest.post(new URL("/sessions", target.url))).pipe(
        Effect.flatMap(refuseUnless(target.url, [200])),
      );

      return yield* HttpClientResponse.schemaBodyJson(CreateSessionResponse)(response).pipe(
        Effect.mapError((cause) => new RelayUnavailable({ relay: target.url, cause })),
      );
    });

    const checkSession = Effect.fn("RelayClient.checkSession")(function* (
      relay: string,
      session: CreateSessionResponse,
    ) {
      const response = yield* call(relay, sessionRequest("GET", relay, session)).pipe(
        Effect.flatMap(refuseUnless(relay, [204, 404])),
      );

      return response.status === 204;
    });

    const deleteSession = Effect.fn("RelayClient.deleteSession")(function* (
      relay: string,
      session: CreateSessionResponse,
    ) {
      yield* call(relay, sessionRequest("DELETE", relay, session)).pipe(
        Effect.flatMap(refuseUnless(relay, [204, 404])),
      );
    });

    return { createSession, checkSession, deleteSession } as const;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
