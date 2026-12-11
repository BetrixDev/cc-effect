import { ChatBox } from "@cc-effect/advanced-peripherals";
import type { TextComponent } from "@cc-effect/advanced-peripherals";
import { Peripheral } from "@cc-effect/cc";
import { ClaimLink } from "@cc-effect/peripherals";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { parse } from "../commands/parse.ts";
import type { Reply } from "./access.ts";
import { runCommand } from "./commands.ts";
import type { Network } from "./network.ts";
import { logTo } from "./state.ts";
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

const reportClaim = (ref: SubscriptionRef.SubscriptionRef<State>, link: ClaimLink) =>
  link.claim.pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          logTo(ref, "The Claim Link isn't in a claimed chunk: nobody can use commands.", "orange"),
        onSome: (claim) => logTo(ref, `Listening to players trusted by ${claim.team.name}`, "lightBlue"),
      }),
    ),
    Effect.ignore,
  );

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
 * Runs every `!` command said by a player the Claim Link's claim trusts (nobody else is heard),
 * replying to its sender alone through the Chat Box.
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
    const link = yield* Peripheral.find(ClaimLink);
    const outbox = yield* Queue.unbounded<Outgoing>();

    yield* Effect.forkScoped(
      Stream.fromQueue(outbox).pipe(Stream.runForEach((outgoing) => send(box, outgoing))),
    );

    yield* reportClaim(ref, link);

    yield* Effect.forkScoped(link.changes.pipe(Stream.runForEach(() => reportClaim(ref, link))));

    yield* link.chat.pipe(
      Stream.runForEach((message) =>
        Effect.gen(function* () {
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
