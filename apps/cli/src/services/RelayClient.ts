import { CreateSessionResponse } from "@cc-effect/protocol";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export class RelayUnavailable extends Schema.TaggedError<
  RelayUnavailable,
  { readonly brand: unique symbol }
>()("RelayUnavailable", {
  relay: Schema.String,
  cause: Schema.Defect(),
}) {}

/** Talks to a relay over HTTP (session bootstrap); `--relay` is required until the local relay exists. */
export class RelayClient extends Context.Service<RelayClient>()("cc-effect/RelayClient", {
  make: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const createSession = Effect.fn("RelayClient.createSession")(function* (relay: Option.Option<string>) {
      if (Option.isNone(relay)) {
        return yield* Effect.die("local relay not implemented yet: pass --relay <url>");
      }

      return yield* http.post(new URL("/sessions", relay.value)).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(CreateSessionResponse)),
        Effect.mapError((cause) => new RelayUnavailable({ relay: relay.value, cause })),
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
