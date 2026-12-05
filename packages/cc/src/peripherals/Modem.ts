import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";

/** A channel outside 0..65535, or one more than the 128 a modem can have open. */
export class ModemChannelError extends Data.TaggedError("ModemChannelError")<{
  readonly peripheral: string;
  readonly channel: number;
  readonly message: string;
}> {}

/** A message received on an open channel. */
export interface ModemMessage {
  readonly channel: number;
  readonly replyChannel: number;
  readonly payload: unknown;
  /** Blocks away; `None` when the sender is in another dimension, or across a wired network. */
  readonly distance: Option.Option<number>;
}

/** A modem (`modem`), wired or wireless. */
export interface Modem {
  readonly name: string;
  readonly isWireless: Effect.Effect<boolean, PeripheralFailure>;
  /**
   * The messages arriving on `channel`, which is open while the stream runs (and while any other
   * stream on the same modem and channel runs).
   */
  readonly messages: (channel: number) => Stream.Stream<ModemMessage, ModemChannelError | PeripheralFailure>;
  /** Sends `payload` on `channel`; `replyChannel` defaults to `channel`. */
  readonly transmit: (message: {
    readonly channel: number;
    readonly replyChannel?: number | undefined;
    readonly payload: unknown;
  }) => Effect.Effect<void, ModemChannelError | PeripheralFailure>;
}

/** A wired modem: also the names of the peripherals on its network, and its own name there. */
export interface WiredModem extends Modem {
  readonly remoteNames: Effect.Effect<ReadonlyArray<string>, PeripheralFailure>;
  /** `None` when the modem isn't connected to a network. */
  readonly localName: Effect.Effect<Option.Option<string>, PeripheralFailure>;
}

const MAX_CHANNEL = 65_535;

const opened = new Map<string, number>();

const checked = (device: Device, channel: number) =>
  Number.isInteger(channel) && channel >= 0 && channel <= MAX_CHANNEL
    ? Effect.succeed(channel)
    : Effect.fail(
        new ModemChannelError({
          peripheral: device.name,
          channel,
          message: `expected a channel in 0..${MAX_CHANNEL}`,
        }),
      );

const open = (device: Device, channel: number) => {
  const key = `${device.name}:${channel}`;

  const acquire = Effect.suspend(() => {
    const count = opened.get(key) ?? 0;

    opened.set(key, count + 1);

    return count > 0
      ? Effect.void
      : device.run("open", channel).pipe(
          Effect.tapError(() => Effect.sync(() => opened.set(key, (opened.get(key) ?? 1) - 1))),
          Effect.catchTag("PeripheralCallError", (error) =>
            Effect.fail(new ModemChannelError({ peripheral: device.name, channel, message: error.message })),
          ),
        );
  });

  const release = Effect.suspend(() => {
    const count = (opened.get(key) ?? 1) - 1;

    if (count > 0) {
      opened.set(key, count);

      return Effect.void;
    }

    opened.delete(key);

    return Effect.ignore(device.run("close", channel));
  });

  return Effect.acquireRelease(Effect.andThen(checked(device, channel), acquire), () => release);
};

const messageOf = (channel: number, params: ReadonlyArray<unknown>): ReadonlyArray<ModemMessage> => {
  const [on, replyChannel, payload, distance] = params;

  return on === channel && typeof replyChannel === "number"
    ? [
        {
          channel,
          replyChannel,
          payload,
          distance: typeof distance === "number" ? Option.some(distance) : Option.none(),
        },
      ]
    : [];
};

const modem = (device: Device): Modem => ({
  name: device.name,
  isWireless: device.get(Decode.boolean, "isWireless"),
  messages: (channel) =>
    Stream.unwrap(
      Effect.as(
        open(device, channel),
        device
          .events("modem_message")
          .pipe(Stream.flatMap((params) => Stream.fromIterable(messageOf(channel, params)))),
      ),
    ),
  transmit: ({ channel, replyChannel, payload }) =>
    Effect.all([checked(device, channel), checked(device, replyChannel ?? channel)]).pipe(
      Effect.andThen(([to, reply]) => device.run("transmit", to, reply, payload)),
    ),
});

export const Modem = kind("modem", modem);

export const WiredModem = kind(
  "modem",
  (device): WiredModem => ({
    ...modem(device),
    remoteNames: device.get(Decode.strings, "getNamesRemote"),
    localName: device.get(Decode.optional(Decode.string), "getNameLocal"),
  }),
  { accepts: (device) => Effect.map(device.get(Decode.boolean, "isWireless"), (wireless) => !wireless) },
);
