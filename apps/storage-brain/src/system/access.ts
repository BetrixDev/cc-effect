import { PlayerDetector } from "@cc-effect/advanced-peripherals";
import { Peripheral } from "@cc-effect/cc";
import type { ClaimChatMessage } from "@cc-effect/peripherals";
import * as Effect from "effect/Effect";
import type { State } from "./state.ts";

/** A reply line, and its colour in chat. */
export interface Reply {
  readonly text: string;
  readonly tone: "white" | "green" | "red" | "yellow" | "gray" | "aqua";
}

/** Who sent a command: a player the Claim Link's claim trusts. */
export type Sender = Pick<ClaimChatMessage, "username" | "uuid">;

const line = (text: string, tone: Reply["tone"] = "white"): Reply => ({ text, tone });

/**
 * Whether `sender` may run a command now. Only trusted players are heard at all; with `range` set
 * and a Player Detector attached, commands that change things also need them that close to it.
 */
export const permit = (state: State, sender: Sender, changes: boolean): Effect.Effect<Reply | undefined> =>
  Effect.gen(function* () {
    const range = state.config.range;

    if (!changes || range === undefined) {
      return undefined;
    }

    const detector = yield* Effect.option(Peripheral.find(PlayerDetector));

    if (detector._tag === "None") {
      return undefined;
    }

    const near = yield* detector.value
      .isInRange(range, sender.username)
      .pipe(Effect.orElseSucceed(() => true));

    return near ? undefined : line(`Come within ${range} blocks of the Storage Brain to do that.`, "red");
  });
