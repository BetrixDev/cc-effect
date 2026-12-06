import { renderAgent } from "@cc-effect/agent";
import { CLOSE_REPLACED, ComputerId } from "@cc-effect/protocol";
import type { CreateSessionResponse } from "@cc-effect/protocol";
import {
  agentJoined,
  agentLeft,
  rejected,
  routeFromAgent,
  routeFromDev,
  secretsEqual,
} from "@cc-effect/relay-core";
import type { Outbound, PeerRole } from "@cc-effect/relay-core";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Socket from "effect/socket/Socket";

interface Connection {
  readonly writer: Socket.Writer;
}

const ignoringClosedPeer = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.asVoid(Effect.exit(effect));

const textOf = (chunk: Uint8Array | string) =>
  typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);

const bearer = (header: string | undefined) =>
  header?.startsWith("Bearer ") === true ? header.slice("Bearer ".length) : "";

const notFound = HttpServerResponse.text("not found", { status: 404 });

const forbidden = HttpServerResponse.text("forbidden", { status: 403 });

/**
 * The in-process relay `cc-effect dev` runs when `--relay` is omitted: the same routes as
 * `apps/relay`, for the CLI's one session, with connections held in memory instead of
 * Durable Object socket tags. `origin` is what computers use to reach it (LAN address).
 * Platform-agnostic: serve it with `HttpRouter.serve` on any `HttpServer`.
 */
export const localRelayRoutes = (session: CreateSessionResponse, origin: string) => {
  const isSession = (id: string | undefined) => id === session.sessionId;

  return Layer.effectDiscard(
    Effect.gen(function* () {
      const router = yield* HttpRouter.HttpRouter;
      const dev = yield* Ref.make(Option.none<Connection>());
      const agents = yield* Ref.make(new Map<ComputerId, Connection>());

      const deliver = Effect.fn(function* (outbound: Outbound) {
        const target =
          outbound.to.role === "dev"
            ? yield* Ref.get(dev)
            : Option.fromUndefinedOr((yield* Ref.get(agents)).get(outbound.to.id));

        if (Option.isSome(target)) {
          yield* ignoringClosedPeer(target.value.writer.write(outbound.frame));
        }
      });

      const receive = Effect.fn(
        function* (peer: PeerRole, raw: string) {
          const outbound =
            peer.role === "agent"
              ? [yield* routeFromAgent(peer.id, raw)]
              : yield* routeFromDev(raw, [...(yield* Ref.get(agents)).keys()]);

          yield* Effect.forEach(outbound, deliver, { discard: true });
        },
        Effect.catchTag("MalformedFrame", (error) =>
          Effect.logWarning("dropped malformed frame", error).pipe(
            Effect.andThen(rejected(error)),
            Effect.flatMap(deliver),
          ),
        ),
      );

      const replace = (previous: Option.Option<Connection>) =>
        Option.match(previous, {
          onNone: () => Effect.void,
          onSome: (old) =>
            ignoringClosedPeer(old.writer.write(new Socket.CloseEvent(CLOSE_REPLACED, "replaced"))),
        });

      const serveSocket = Effect.fn(function* (
        peer: PeerRole,
        attach: (connection: Connection) => Effect.Effect<void>,
        detach: (connection: Connection) => Effect.Effect<void>,
      ) {
        const request = yield* HttpServerRequest;
        const socket = yield* request.upgrade;
        const connection: Connection = { writer: yield* socket.writer };
        const reader = yield* socket.reader;

        yield* attach(connection);

        yield* Effect.forever(
          reader.pull.pipe(
            Effect.flatMap((chunks) =>
              Effect.forEach(chunks, (chunk) => receive(peer, textOf(chunk)), { discard: true }),
            ),
          ),
        ).pipe(Effect.ignore, Effect.ensuring(detach(connection)));

        return HttpServerResponse.empty();
      });

      const serveDev = serveSocket(
        { role: "dev" },
        (connection) => Ref.getAndSet(dev, Option.some(connection)).pipe(Effect.flatMap(replace)),
        (connection) =>
          Ref.update(dev, (current) =>
            Option.exists(current, (c) => c === connection) ? Option.none() : current,
          ),
      );

      const serveAgent = (id: ComputerId) =>
        serveSocket(
          { role: "agent", id },
          (connection) =>
            Ref.modify(agents, (current) => [
              Option.fromUndefinedOr(current.get(id)),
              new Map(current).set(id, connection),
            ]).pipe(Effect.flatMap(replace), Effect.andThen(agentJoined(id)), Effect.flatMap(deliver)),
          (connection) =>
            Ref.modify(agents, (current) => {
              if (current.get(id) !== connection) {
                return [false, current];
              }

              const next = new Map(current);

              next.delete(id);

              return [true, next];
            }).pipe(
              Effect.flatMap((left) => (left ? agentLeft(id).pipe(Effect.flatMap(deliver)) : Effect.void)),
            ),
        );

      yield* router.addAll([
        HttpRouter.route(
          "GET",
          "/s/:session/:secret",
          Effect.gen(function* () {
            const { session: id, secret = "" } = yield* HttpRouter.params;

            if (!isSession(id) || !secretsEqual(session.agentSecret, secret)) {
              return notFound;
            }

            const lua = renderAgent({
              relayWsUrl: `${origin.replace(/^http/u, "ws")}/ws/agent/${session.sessionId}`,
              agentSecret: session.agentSecret,
              installUrl: session.installUrl,
            });

            return HttpServerResponse.text(lua, { contentType: "text/x-lua" });
          }),
          { redactedParams: ["secret"] },
        ),

        HttpRouter.route(
          "GET",
          "/ws/dev/:session",
          Effect.gen(function* () {
            const request = yield* HttpServerRequest;
            const { session: id } = yield* HttpRouter.params;

            if (!isSession(id)) {
              return notFound;
            }

            if (!secretsEqual(session.devToken, bearer(request.headers["authorization"]))) {
              return forbidden;
            }

            return yield* serveDev;
          }),
        ),

        HttpRouter.route(
          "GET",
          "/ws/agent/:session",
          Effect.gen(function* () {
            const request = yield* HttpServerRequest;
            const { session: id } = yield* HttpRouter.params;
            const computerId = new URL(request.url, "http://relay").searchParams.get("id") ?? "";

            if (!isSession(id)) {
              return notFound;
            }

            if (
              !secretsEqual(session.agentSecret, bearer(request.headers["authorization"])) ||
              !/^\d+$/u.test(computerId)
            ) {
              return forbidden;
            }

            return yield* serveAgent(ComputerId.make(Number(computerId)));
          }),
        ),
      ]);
    }),
  );
};
