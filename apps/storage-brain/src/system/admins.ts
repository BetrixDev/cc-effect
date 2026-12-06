import { PlayerDetector } from "@cc-effect/advanced-peripherals";
import type { ChatMessage } from "@cc-effect/advanced-peripherals";
import { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { Pairing } from "../board/report.ts";
import type { Role } from "../commands/syntax.ts";
import { logTo } from "./state.ts";
import type { State } from "./state.ts";
import { save } from "./store.ts";
import type { Admins } from "./store.ts";
import { withField } from "../domain/fields.ts";

/** A reply line, and its colour in chat. */
export interface Reply {
  readonly text: string;
  readonly tone: "white" | "green" | "red" | "yellow" | "gray" | "aqua";
}

const line = (text: string, tone: Reply["tone"] = "white"): Reply => ({ text, tone });

const ownerCodeLife = 10 * 60_000;
const adminCodeLife = 5 * 60_000;

const roleOf = (admins: Admins, uuid: string): Role =>
  admins.owner?.uuid === uuid ? "owner" : admins.admins.has(uuid) ? "admin" : "anyone";

const ranks: Readonly<Record<Role, number>> = { anyone: 0, admin: 1, owner: 2 };

const newCode = () => String(math.random(100_000, 999_999));

/**
 * Whether `sender` may run a command needing `needed`. With `range` set and a Player Detector
 * attached, admins must also be that close to it.
 */
export const permit = (state: State, sender: ChatMessage, needed: Role): Effect.Effect<Reply | undefined> =>
  Effect.gen(function* () {
    const role = roleOf(state.admins, sender.uuid);

    if (ranks[role] < ranks[needed]) {
      return line(
        state.admins.owner === undefined
          ? "Nobody owns this Storage Brain yet: claim it with the code on its monitor."
          : `Only the ${needed === "owner" ? "owner" : "owner and admins"} can do that.`,
        "red",
      );
    }

    const range = state.config.range;

    if (needed === "anyone" || range === undefined) {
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

/** Shows a fresh owner code while nobody owns the brain (a new one when the last runs out). */
export const ensureOwnerCode = (state: SubscriptionRef.SubscriptionRef<State>) =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(state);
    const now = os.epoch("utc");

    if (
      current.admins.owner !== undefined ||
      (current.pairing !== undefined && current.pairing.expiresAt > now)
    ) {
      return;
    }

    const code = newCode();
    const pairing: Pairing = { code, role: "owner", expiresAt: now + ownerCodeLife };

    yield* SubscriptionRef.update(state, (latest) => ({ ...latest, pairing }));

    yield* logTo(
      state,
      `No owner yet: say "!admin claim ${code}" in chat to claim this Storage Brain.`,
      "yellow",
    );
  });

const remember = (state: SubscriptionRef.SubscriptionRef<State>, admins: Admins) =>
  Effect.andThen(
    SubscriptionRef.update(state, (current) => ({ ...current, admins })),
    save.admins(admins).pipe(Effect.orElseSucceed(() => undefined)),
  );

/** `!admin claim`, `pair`, `add`, `remove` and `list`. */
export const adminCommand = (
  state: SubscriptionRef.SubscriptionRef<State>,
  sender: ChatMessage,
  command:
    | { readonly _tag: "AdminClaim"; readonly code: string }
    | { readonly _tag: "AdminPair" }
    | { readonly _tag: "AdminAdd"; readonly player: string }
    | { readonly _tag: "AdminRemove"; readonly player: string }
    | { readonly _tag: "AdminList" },
): Effect.Effect<ReadonlyArray<Reply>> =>
  Effect.gen(function* () {
    const current = yield* SubscriptionRef.get(state);
    const { admins } = current;
    const now = os.epoch("utc");

    switch (command._tag) {
      case "AdminClaim": {
        const pairing = current.pairing;

        if (pairing === undefined || pairing.expiresAt <= now || pairing.code !== command.code) {
          yield* logTo(state, `${sender.username} typed a wrong admin code`, "orange");

          return [line("That code isn't on the monitor (it may have run out).", "red")];
        }

        const next: Admins =
          pairing.role === "owner"
            ? { owner: { uuid: sender.uuid, name: sender.username }, admins: admins.admins }
            : { owner: admins.owner, admins: new Map([...admins.admins, [sender.uuid, sender.username]]) };

        yield* SubscriptionRef.update(state, (latest) => withField(latest, "pairing", undefined));

        yield* remember(state, next);

        yield* logTo(
          state,
          `${sender.username} is now ${pairing.role === "owner" ? "the owner" : "an admin"}`,
          "lime",
        );

        return [
          line(
            pairing.role === "owner" ? "You own this Storage Brain now. Try !help." : "You are an admin now.",
            "green",
          ),
        ];
      }
      case "AdminPair": {
        const pairing: Pairing = { code: newCode(), role: "admin", expiresAt: now + adminCodeLife };

        yield* SubscriptionRef.update(state, (latest) => ({ ...latest, pairing }));

        return [
          line("An admin code is on the monitor for 5 minutes: whoever types it becomes an admin.", "yellow"),
        ];
      }
      case "AdminAdd": {
        const player = current.players.get(command.player);

        if (player === undefined) {
          return [
            line(
              `I haven't seen ${command.player} in chat yet. Ask them to say anything, then try again,`,
              "red",
            ),
            line("or use !admin pair to put a code on the monitor.", "red"),
          ];
        }

        if (roleOf(admins, player.uuid) !== "anyone") {
          return [line(`${player.name} can already do that.`, "yellow")];
        }

        yield* remember(state, {
          owner: admins.owner,
          admins: new Map([...admins.admins, [player.uuid, player.name]]),
        });

        yield* logTo(state, `${player.name} is now an admin`, "lime");

        return [line(`${player.name} is an admin now.`, "green")];
      }
      case "AdminRemove": {
        const found = [...admins.admins].find(([, name]) => name.toLowerCase() === command.player);

        if (found === undefined) {
          return [line(`${command.player} isn't an admin.`, "red")];
        }

        const rest = new Map(admins.admins);

        rest.delete(found[0]);

        yield* remember(state, { owner: admins.owner, admins: rest });

        yield* logTo(state, `${found[1]} is no longer an admin`, "orange");

        return [line(`${found[1]} is no longer an admin.`, "green")];
      }
      case "AdminList":
        return [
          line(`Owner: ${admins.owner?.name ?? "nobody yet"}`, "aqua"),
          line(
            admins.admins.size === 0 ? "Admins: none" : `Admins: ${[...admins.admins.values()].join(", ")}`,
            "white",
          ),
        ];
    }
  });
