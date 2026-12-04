import { DevEnvelopeJson, DevInboundJson } from "@cc-effect/protocol";
import type { CreateSessionResponse, DevEnvelope, DevInbound } from "@cc-effect/protocol";
import * as Console from "effect/Console";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Socket from "effect/socket/Socket";

const decodeInbound = Schema.decodeEffect(DevInboundJson);

const encodeEnvelope = Schema.encodeEffect(DevEnvelopeJson);

const REPLACED = 4000;

/** Another `cc-effect dev` connected to this session; the relay keeps only the newest. */
export class SessionTakenOver extends Data.TaggedError("SessionTakenOver")<{ readonly sessionId: string }> {
  override get message() {
    return `another cc-effect dev took over session ${this.sessionId}; stopping this one`;
  }
}

const isReplaced = (error: Socket.SocketError) =>
  error.reason._tag === "SocketCloseError" && error.reason.code === REPLACED;

const textOf = (chunk: Uint8Array | string) =>
  typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);

/**
 * The dev side of a relay session: a websocket to `/ws/dev/<session>` that reconnects with backoff.
 * Incoming frames are decoded into `inbound`; `send` drops (logged at debug level) while disconnected.
 * When the relay closes the socket as "replaced" (another dev took the session), it stops
 * reconnecting and `takenOver` fails with `SessionTakenOver`; reconnecting would take it back.
 */
export const makeDevChannel = Effect.fn("makeDevChannel")(function* (
  relay: string,
  session: CreateSessionResponse,
) {
  const inbound = yield* Queue.unbounded<DevInbound>();
  const takenOver = yield* Deferred.make<never, SessionTakenOver>();
  const writer = yield* Ref.make(Option.none<Socket.Writer>());
  const url = `${new URL(relay).origin.replace(/^http/u, "ws")}/ws/dev/${session.sessionId}`;

  const receive = (chunk: Uint8Array | string) =>
    decodeInbound(textOf(chunk)).pipe(
      Effect.flatMap((message) => Queue.offer(inbound, message)),
      Effect.catchTag("SchemaError", (error) =>
        Effect.logWarning("ignored malformed frame from relay", error),
      ),
    );

  const connectOnce = Effect.gen(function* () {
    const socket = yield* Socket.makeWebSocket(url, {
      headers: { Authorization: `Bearer ${session.devToken}` },
    });

    const socketWriter = yield* socket.writer;
    const reader = yield* socket.reader;

    yield* Ref.set(writer, Option.some(socketWriter));

    yield* Console.log("connected to relay");

    return yield* Effect.forever(
      reader.pull.pipe(Effect.flatMap((chunks) => Effect.forEach(chunks, receive, { discard: true }))),
    );
  }).pipe(Effect.scoped, Effect.ensuring(Ref.set(writer, Option.none())));

  yield* connectOnce.pipe(
    Effect.tapError((error) =>
      isReplaced(error) ? Effect.void : Effect.logWarning("relay connection lost, reconnecting", error),
    ),
    Effect.retry({
      schedule: Schedule.min([Schedule.exponential("500 millis"), Schedule.spaced("10 seconds")]),
      while: (error) => !isReplaced(error),
    }),
    Effect.catch(() => Deferred.fail(takenOver, new SessionTakenOver({ sessionId: session.sessionId }))),
    Effect.forkScoped,
  );

  const send = Effect.fn("DevChannel.send")(function* (envelope: DevEnvelope) {
    const current = yield* Ref.get(writer);

    if (Option.isNone(current)) {
      return yield* Effect.logDebug(`not connected; dropped ${envelope.message._tag}`);
    }

    const frame = yield* encodeEnvelope(envelope).pipe(Effect.orDie);

    yield* current.value
      .write(frame)
      .pipe(Effect.catchTag("SocketError", (error) => Effect.logWarning("send failed", error)));
  });

  return { inbound, send, takenOver: Deferred.await(takenOver) } as const;
});
