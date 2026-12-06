import { ChatBox } from "@cc-effect/advanced-peripherals";
import type { ChatMessage, TextComponent } from "@cc-effect/advanced-peripherals";
import { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { parse } from "../commands/parse.ts";
import type { Reply } from "./admins.ts";
import { runCommand } from "./commands.ts";
import type { Network } from "./network.ts";
import type { State } from "./state.ts";

interface Outgoing {
  readonly player: string;
  readonly replies: ReadonlyArray<Reply>;
}

const component = (replies: ReadonlyArray<Reply>): TextComponent =>
  replies.map((reply, index) => ({ text: index === 0 ? reply.text : `\n${reply.text}`, color: reply.tone }));

const send = (box: ChatBox, outgoing: Outgoing) =>
  box
    .tell(
      outgoing.player,
      { text: "", extra: [component(outgoing.replies)] },
      { prefix: "Brain", bracketColor: "&3" },
    )
    .pipe(
      Effect.retry({
        while: (error) => error._tag === "ApCooldown",
        schedule: Schedule.spaced("250 millis"),
        times: 40,
      }),
      Effect.catch((error) => Effect.logWarning(`couldn't reply to ${outgoing.player}: ${error._tag}`)),
    );

const remember = (ref: SubscriptionRef.SubscriptionRef<State>, message: ChatMessage) =>
  SubscriptionRef.update(ref, (current) => {
    const key = message.username.toLowerCase();

    if (current.players.get(key)?.uuid === message.uuid) {
      return current;
    }

    return {
      ...current,
      players: new Map([...current.players, [key, { uuid: message.uuid, name: message.username }]]),
    };
  });

const firstRead = (ref: SubscriptionRef.SubscriptionRef<State>) =>
  Effect.race(
    SubscriptionRef.changes(ref).pipe(
      Stream.filter((state) => state.snapshot !== undefined || state.problem !== undefined),
      Stream.take(1),
      Stream.runDrain,
    ),
    Effect.sleep("15 seconds"),
  );

/**
 * Listens to chat on the Chat Box and runs every `!` command, replying to its sender alone.
 * Commands wait for the first read of the network, so they see what it holds. Replies wait their
 * turn: the Chat Box takes one message a second.
 */
export const serveChat = (
  ref: SubscriptionRef.SubscriptionRef<State>,
  network: Network,
  update: Effect.Effect<ReadonlyArray<Reply>>,
) =>
  Effect.gen(function* () {
    const box = yield* Peripheral.find(ChatBox);
    const outbox = yield* Queue.unbounded<Outgoing>();

    yield* Effect.forkScoped(
      Stream.fromQueue(outbox).pipe(Stream.runForEach((outgoing) => send(box, outgoing))),
    );

    yield* box.messages.pipe(
      Stream.runForEach((message) =>
        Effect.gen(function* () {
          yield* remember(ref, message);

          const parsed = parse(message.message);

          if (parsed._tag === "NotCommand") {
            return;
          }

          yield* firstRead(ref);

          const replies =
            parsed._tag === "Invalid"
              ? [{ text: parsed.message, tone: "red" } satisfies Reply]
              : yield* runCommand(ref, network, message, parsed.command, update);

          yield* Queue.offer(outbox, { player: message.username, replies });
        }),
      ),
    );
  }).pipe(Effect.scoped);
