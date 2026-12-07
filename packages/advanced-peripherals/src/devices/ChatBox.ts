import { Events, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { confirm, positional } from "../internal/call.ts";
import type { ApFailure } from "../internal/call.ts";
import type { FormattingCode, TextComponent } from "./text.ts";

/**
 * A message: a plain string (with `&` formatting codes, as AP converts them), or a `TextComponent`
 * object or list, sent as JSON text.
 */
export type Message = string | Exclude<TextComponent, string>;

/** How a message is sent. */
export interface SendOptions {
  /** Shown in brackets before the message; AP's configured default (`AP`) if not given. */
  readonly prefix?: Message | undefined;
  /** Two characters around the prefix, e.g. `"<>"`; `"[]"` if not given. */
  readonly brackets?: string | undefined;
  /** Formatting for the brackets, e.g. `"&6"` or `"&6&l"`. */
  readonly bracketColor?: FormattingCode | `${FormattingCode}${FormattingCode}` | undefined;
  /** Only players within this many blocks; AP's configured maximum if not given. */
  readonly range?: number | undefined;
}

/** A chat message a player sent, as the Chat Box saw it. */
export interface ChatMessage {
  readonly username: string;
  readonly uuid: string;
  /** The message, as UTF-8. */
  readonly message: string;
  /** Sent with a leading `$`: hidden from other players, still seen by Chat Boxes. */
  readonly hidden: boolean;
}

/** A Chat Box (`chat_box`): sends chat messages and toasts, and hears what players say. */
export interface ChatBox {
  readonly name: string;
  /** Says `message` to every player in range. */
  readonly say: (message: Message, options?: SendOptions) => Effect.Effect<void, ApFailure>;
  /**
   * Says `message` to one player (by name or UUID). A `TextComponent` can't be limited by `range`:
   * AP reads that argument as two different ones.
   */
  readonly tell: {
    (player: string, message: string, options?: SendOptions): Effect.Effect<void, ApFailure>;
    (
      player: string,
      message: Exclude<TextComponent, string>,
      options?: Omit<SendOptions, "range">,
    ): Effect.Effect<void, ApFailure>;
  };
  /** Shows a toast (the pop-up advancements use) to one player. */
  readonly toast: (
    player: string,
    toast: { readonly title: Message; readonly message: Message },
    options?: SendOptions,
  ) => Effect.Effect<void, ApFailure>;
  /**
   * Chat messages from players. AP queues these for every Chat Box, so with more than one attached
   * each message arrives once per box.
   */
  readonly messages: Stream.Stream<ChatMessage>;
}

const json = (component: TextComponent) => textutils.serialiseJSON(component, { unicode_strings: true });

const isPlain = (message: Message): message is string => typeof message === "string";

const prefixOf = (prefix: Message | undefined) =>
  prefix === undefined ? "" : isPlain(prefix) ? prefix : json(prefix);

const decoration = (options: SendOptions | undefined) => [
  prefixOf(options?.prefix),
  options?.brackets ?? "[]",
  options?.bracketColor ?? "",
];

const isUuid = (value: string) => value.length === 36 && value.charAt(8) === "-" && value.charAt(23) === "-";

const message = (username: unknown, text: unknown, uuid: unknown, hidden: unknown, utf8: unknown) =>
  typeof username === "string" && typeof text === "string"
    ? [
        {
          username,
          uuid: typeof uuid === "string" ? uuid : "",
          message: typeof utf8 === "string" ? utf8 : text,
          hidden: hidden === true,
        },
      ]
    : [];

const chatMessage = (params: ReadonlyArray<unknown>): ReadonlyArray<ChatMessage> => {
  const [first, second, third, hidden, utf8] = params;

  return typeof first !== "string" || isUuid(first)
    ? message(second, third, first, hidden, utf8)
    : message(first, second, third, hidden, utf8);
};

const optionsFor = (options: SendOptions | undefined, player: string | undefined) => ({
  player,
  prefix: options?.prefix === undefined ? undefined : prefixOf(options.prefix),
  brackets: options?.brackets,
  bracketsColor: options?.bracketColor,
  range: options?.range,
  utf8: true,
});

const modernChatBox = (device: Peripheral.Device): ChatBox => ({
  name: device.name,
  say: (message, options) =>
    isPlain(message)
      ? confirm(device, "sendMessage", message, optionsFor(options, undefined))
      : confirm(device, "sendFormattedMessage", json(message), optionsFor(options, undefined)),
  tell: (player: string, message: Message, options?: SendOptions) =>
    isPlain(message)
      ? confirm(device, "sendMessage", message, optionsFor(options, player))
      : confirm(device, "sendFormattedMessage", json(message), optionsFor(options, player)),
  toast: (player, { title, message }, options) =>
    isPlain(title) && isPlain(message)
      ? confirm(device, "sendToast", { ...optionsFor(options, player), title, message })
      : confirm(device, "sendFormattedToast", {
          ...optionsFor(options, player),
          title: json(isPlain(title) ? { text: title } : title),
          message: json(isPlain(message) ? { text: message } : message),
        }),
  messages: chatMessages,
});

/** Chat messages from players, for every Chat Box attached (`ChatBox.messages` is the same). */
export const chatMessages: Stream.Stream<ChatMessage> = Events.stream("chat").pipe(
  Stream.flatMap(([, ...params]) => Stream.fromIterable(chatMessage(params))),
);

const legacyChatBox = (device: Peripheral.Device): ChatBox => ({
  name: device.name,
  say: (message, options) =>
    isPlain(message)
      ? confirm(
          device,
          "sendMessage",
          ...positional(message, ...decoration(options), options?.range ?? -1, true),
        )
      : confirm(
          device,
          "sendFormattedMessage",
          ...positional(json(message), ...decoration(options), options?.range),
        ),
  tell: (player: string, message: Message, options?: SendOptions) =>
    isPlain(message)
      ? confirm(
          device,
          "sendMessageToPlayer",
          ...positional(message, player, ...decoration(options), options?.range ?? -1, true),
        )
      : confirm(device, "sendFormattedMessageToPlayer", json(message), player, ...decoration(options)),
  toast: (player, { title, message }, options) =>
    isPlain(title) && isPlain(message)
      ? confirm(
          device,
          "sendToastToPlayer",
          ...positional(message, title, player, ...decoration(options), options?.range ?? -1, true),
        )
      : confirm(
          device,
          "sendFormattedToastToPlayer",
          ...positional(
            json(isPlain(message) ? { text: message } : message),
            json(isPlain(title) ? { text: title } : title),
            player,
            ...decoration(options),
            options?.range,
          ),
        ),
  messages: chatMessages,
});

/**
 * Advanced Peripherals 0.8 dropped the `*ToPlayer` methods (the player is an option) and reordered
 * the `chat` event; a Chat Box without `sendMessageToPlayer` is one of those.
 */
export const ChatBox = Peripheral.kind(["chat_box", "chatBox"], (device): ChatBox =>
  (peripheral.getMethods(device.name) ?? []).includes("sendMessageToPlayer")
    ? legacyChatBox(device)
    : modernChatBox(device),
);
