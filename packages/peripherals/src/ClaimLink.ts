import { Lua, Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { refined } from "./errors.ts";
import type { PeripheralsFailure } from "./errors.ts";

/** The team that owns a claim. `color` is `0xRRGGBB`. */
export interface Team {
  readonly id: string;
  readonly name: string;
  readonly color: number;
  /** A party team (several players), rather than one player's own team. */
  readonly party: boolean;
}

/** The claim a Claim Link stands in. */
export interface Claim {
  readonly team: Team;
  readonly forceLoaded: boolean;
}

/** A player the claim's team trusts: `owner`, `officer`, `member`, or `ally`. */
export interface Member {
  readonly name: string;
  readonly uuid: string;
  readonly rank: "owner" | "officer" | "member" | "ally" | (string & {});
  readonly online: boolean;
}

/** A chat message from a player the claim trusts. */
export interface ClaimChatMessage {
  readonly username: string;
  readonly uuid: string;
  readonly message: string;
}

/**
 * A Claim Link (`claim_link`): which FTB Chunks claim it stands in, who that claim's team trusts,
 * and chat from only those players. Outside a claim, or with no claims mod, it hears nothing.
 */
export interface ClaimLink {
  readonly name: string;
  /** The claims mod in use: `ftbchunks`, or `none`. */
  readonly provider: Effect.Effect<string, Peripheral.PeripheralFailure>;
  /** The claim here; `None` if the chunk isn't claimed. */
  readonly claim: Effect.Effect<Option.Option<Claim>, Peripheral.PeripheralFailure>;
  /** The claim team's members and allies; empty if the chunk isn't claimed. */
  readonly members: Effect.Effect<ReadonlyArray<Member>, Peripheral.PeripheralFailure>;
  /** Whether the claim trusts `player` (name or UUID): a member, or an ally if the server counts allies. */
  readonly isTrusted: (player: string) => Effect.Effect<boolean, PeripheralsFailure>;
  /** Chat from players the claim trusts. Once per Claim Link attached. */
  readonly chat: Stream.Stream<ClaimChatMessage>;
  /** The chunk was claimed, unclaimed or changed hands: whether it is claimed now. */
  readonly changes: Stream.Stream<{ readonly claimed: boolean }>;
}

const team: Lua.Decoder<Team> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    id: get("id", Lua.string),
    name: get("name", Lua.string),
    color: get("color", Lua.number),
    party: get("party", Lua.boolean),
  });
};

const claim: Lua.Decoder<Option.Option<Claim>> = (value) => {
  const get = Lua.at(value);

  return Option.flatMap(get("claimed", Lua.boolean), (claimed) =>
    claimed
      ? Option.map(
          Option.all({ team: get("team", team), forceLoaded: get("forceLoaded", Lua.boolean) }),
          Option.some,
        )
      : Option.some(Option.none()),
  );
};

const member: Lua.Decoder<Member> = (value) => {
  const get = Lua.at(value);

  return Option.all({
    name: get("name", Lua.string),
    uuid: get("uuid", Lua.string),
    rank: get("rank", Lua.string),
    online: get("online", Lua.boolean),
  });
};

const chatOf = (params: ReadonlyArray<Lua.LuaValue>): ReadonlyArray<ClaimChatMessage> => {
  const [username, uuid, message] = params;

  return typeof username === "string" && typeof uuid === "string" && typeof message === "string"
    ? [{ username, uuid, message }]
    : [];
};

export const ClaimLink = Peripheral.kind("claim_link", (device): ClaimLink => ({
  name: device.name,
  provider: device.get(Lua.string, "getProvider"),
  claim: device.get(claim, "getClaim"),
  members: device.get(Lua.array(member), "getMembers"),
  isTrusted: (player) => refined(device.name)(device.get(Lua.boolean, "isTrusted", player)),
  chat: device.events("claim_chat").pipe(Stream.flatMap((params) => Stream.fromIterable(chatOf(params)))),
  changes: device
    .events("claim_changed")
    .pipe(
      Stream.flatMap(([claimed]) => Stream.fromIterable(typeof claimed === "boolean" ? [{ claimed }] : [])),
    ),
}));
