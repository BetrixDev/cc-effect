import { CreateSessionResponse, SessionId } from "@cc-effect/protocol";
import { generateSecret, generateSessionId } from "@cc-effect/relay-core";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

export class RelayUnavailable extends Schema.TaggedError<
  RelayUnavailable,
  { readonly brand: unique symbol }
>()("RelayUnavailable", {
  relay: Schema.String,
  cause: Schema.Defect(),
}) {}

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

/** Opens sessions: over HTTP on a deployed relay, or minted in-process for the local relay. */
export class RelayClient extends Context.Service<RelayClient>()("cc-effect/RelayClient", {
  make: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const createSession = Effect.fn("RelayClient.createSession")(function* (target: RelayTarget) {
      if (target._tag === "Local") {
        return yield* mintLocal(originOf(target));
      }

      return yield* http.post(new URL("/sessions", target.url)).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(CreateSessionResponse)),
        Effect.mapError((cause) => new RelayUnavailable({ relay: target.url, cause })),
      );
    });

    const checkSession = Effect.fn("RelayClient.checkSession")(function* (
      relay: string,
      session: CreateSessionResponse,
    ) {
      const response = yield* http
        .get(new URL(`/sessions/${session.sessionId}`, relay), {
          headers: { authorization: `Bearer ${session.devToken}` },
        })
        .pipe(Effect.mapError((cause) => new RelayUnavailable({ relay, cause })));

      return response.status === 204;
    });

    return { createSession, checkSession } as const;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
