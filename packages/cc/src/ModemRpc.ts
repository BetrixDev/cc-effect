import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcClientError from "effect/rpc/RpcClientError";
import type * as RpcMessage from "effect/rpc/RpcMessage";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import type { Modem } from "./peripherals/Modem.ts";

const dataOf = (payload: unknown) =>
  Predicate.hasProperty(payload, "effectRpc") && Predicate.isString(payload.effectRpc)
    ? payload.effectRpc
    : undefined;

const isMessage = <A extends { readonly _tag: string }>(u: unknown): u is A =>
  Predicate.hasProperty(u, "_tag") && Predicate.isString(u._tag);

const decodeAll = <A extends { readonly _tag: string }>(
  parser: RpcSerialization.Parser,
  payload: unknown,
): ReadonlyArray<A> => {
  const data = dataOf(payload);

  if (data === undefined) {
    return [];
  }

  try {
    return parser.decode(data).filter(isMessage<A>);
  } catch {
    return [];
  }
};

const transmit = (
  modem: Modem,
  channel: number,
  replyChannel: number,
  data: string | Uint8Array | undefined,
) =>
  Predicate.isString(data)
    ? modem.transmit({ channel, replyChannel, payload: { effectRpc: data } })
    : Effect.void;

/**
 * The server `Protocol` on `modem`'s `channel`: requests arrive there, and each answer goes to
 * its sender's reply channel. Usually provided through {@link layerServer}.
 */
export const makeServerProtocol = (modem: Modem, channel: number) =>
  RpcServer.Protocol.make(
    Effect.fnUntraced(function* (writeRequest) {
      const serialization = yield* RpcSerialization.RpcSerialization;
      const parser = serialization.makeUnsafe();
      const clients = new Set<number>();

      yield* modem.messages(channel).pipe(
        Stream.runForEach((message) => {
          const requests = decodeAll<RpcMessage.FromClientEncoded>(parser, message.payload);

          if (requests.length > 0) {
            clients.add(message.replyChannel);
          }

          return Effect.forEach(requests, (request) => writeRequest(message.replyChannel, request), {
            discard: true,
          });
        }),
        Effect.orDie,
        Effect.forkScoped({ startImmediately: true }),
      );

      return {
        disconnects: yield* Queue.make<number>(),
        send: (clientId: number, response: RpcMessage.FromServerEncoded) =>
          transmit(modem, clientId, channel, parser.encode(response)).pipe(
            Effect.catchCause((cause) => Effect.logWarning("ModemRpc: couldn't answer a client", cause)),
          ),
        end: (clientId: number) => Effect.sync(() => clients.delete(clientId)),
        clientIds: Effect.sync((): ReadonlySet<number> => new Set(clients)),
        initialMessage: Effect.succeedNone,
        supportsAck: false,
        supportsTransferables: false,
        supportsSpanPropagation: true,
        supportsNotifications: true,
        codecFor: serialization.codecFor,
      };
    }),
  );

/**
 * The client `Protocol`: requests go to the server on `channel`, answers arrive on
 * `replyChannel`. Usually provided through {@link layerClient}.
 */
export const makeClientProtocol = (
  modem: Modem,
  options: { readonly channel: number; readonly replyChannel: number },
) =>
  RpcClient.Protocol.make(
    Effect.fnUntraced(function* (writeResponse, clientIds) {
      const serialization = yield* RpcSerialization.RpcSerialization;
      const parser = serialization.makeUnsafe();
      const owners = new Map<string | number, number>();

      const deliver = (response: RpcMessage.FromServerEncoded) => {
        if (!("requestId" in response)) {
          return Effect.forEach([...clientIds], (clientId) => writeResponse(clientId, response), {
            discard: true,
          });
        }

        const owner = owners.get(response.requestId);

        if (owner === undefined) {
          return Effect.void;
        }

        if (response._tag === "Exit") {
          owners.delete(response.requestId);
        }

        return writeResponse(owner, response);
      };

      yield* modem.messages(options.replyChannel).pipe(
        Stream.runForEach((message) =>
          Effect.forEach(decodeAll<RpcMessage.FromServerEncoded>(parser, message.payload), deliver, {
            discard: true,
          }),
        ),
        Effect.orDie,
        Effect.forkScoped({ startImmediately: true }),
      );

      return {
        send: (clientId: number, request: RpcMessage.FromClientEncoded) => {
          if (request._tag === "Request") {
            owners.set(request.id, clientId);
          }

          return transmit(modem, options.channel, options.replyChannel, parser.encode(request)).pipe(
            Effect.mapError(
              (cause) =>
                new RpcClientError.RpcClientError({
                  reason: new RpcClientError.RpcClientDefect({ message: "ModemRpc: transmit failed", cause }),
                }),
            ),
          );
        },
        supportsAck: false,
        supportsTransferables: false,
        codecFor: serialization.codecFor,
      };
    }),
  );

/**
 * Provides `RpcServer.Protocol` for `RpcServer.layer(group)`, serving on `channel`. `modem` is
 * how to get the modem: a `Peripheral.Service` (`Network`), `Peripheral.find(Modem)`, ...
 */
export const layerServer = <E, R>(options: {
  readonly modem: Effect.Effect<Modem, E, R>;
  readonly channel: number;
}) =>
  Layer.effect(
    RpcServer.Protocol,
    Effect.flatMap(options.modem, (modem) => makeServerProtocol(modem, options.channel)),
  ).pipe(Layer.provide(RpcSerialization.layerJson));

/**
 * Provides `RpcClient.Protocol` for `RpcClient.make(group)`, calling the server on `channel`.
 * Answers come back on `replyChannel`, by default this computer's id; one client per reply
 * channel, as request ids are only unique within a client.
 */
export const layerClient = <E, R>(options: {
  readonly modem: Effect.Effect<Modem, E, R>;
  readonly channel: number;
  readonly replyChannel?: number | undefined;
}) =>
  Layer.effect(
    RpcClient.Protocol,
    Effect.flatMap(options.modem, (modem) =>
      makeClientProtocol(modem, {
        channel: options.channel,
        replyChannel: options.replyChannel ?? os.getComputerID(),
      }),
    ),
  ).pipe(Layer.provide(RpcSerialization.layerJson));
