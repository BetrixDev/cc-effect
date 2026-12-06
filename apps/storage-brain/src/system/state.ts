import type { CraftingJob } from "@cc-effect/advanced-peripherals";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { Colour } from "../board/segments.ts";
import type { LogLine, Pairing, Shown } from "../board/report.ts";
import type { Snapshot } from "../domain/inventory.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Counts } from "../domain/rates.ts";
import type { Rule } from "../domain/rules.ts";
import type { Status } from "../domain/status.ts";
import type { Admins, Config } from "./store.ts";

/** A crafting job Storage Brain started, for a rule (`ruleKey`) or for a player's `!craft`. */
export interface Tracked {
  readonly job: CraftingJob;
  readonly kind: Kind;
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  readonly ruleKey: string | undefined;
  readonly by: string;
  readonly progress: number | undefined;
}

/** Everything Storage Brain knows and remembers while it runs. */
export interface State {
  readonly config: Config;
  readonly rules: ReadonlyMap<string, Rule>;
  readonly admins: Admins;
  readonly players: ReadonlyMap<string, { readonly uuid: string; readonly name: string }>;
  readonly snapshot: Snapshot | undefined;
  readonly problem: string | undefined;
  readonly history: ReadonlyArray<Counts>;
  readonly rates: ReadonlyMap<string, number>;
  readonly statuses: ReadonlyMap<string, Status>;
  readonly tracked: ReadonlyArray<Tracked>;
  readonly failures: ReadonlyMap<
    string,
    { readonly count: number; readonly retryAt: number; readonly reason: string }
  >;
  readonly blocked: ReadonlyMap<string, string>;
  readonly recent: ReadonlyArray<LogLine>;
  readonly log: ReadonlyArray<LogLine>;
  readonly shown: Shown;
  readonly pairing: Pairing | undefined;
  readonly echo: boolean;
}

/** The state at boot, from what was saved. */
export const initialState = (saved: {
  readonly config: Config;
  readonly rules: ReadonlyMap<string, Rule>;
  readonly admins: Admins;
}): State => ({
  ...saved,
  players: new Map(),
  snapshot: undefined,
  problem: undefined,
  history: [],
  rates: new Map(),
  statuses: new Map(),
  tracked: [],
  failures: new Map(),
  blocked: new Map(),
  recent: [],
  log: [],
  shown: { kind: undefined, filter: "", seq: 0 },
  pairing: undefined,
  echo: true,
});

/** The in-game time, `14:32`. */
export const gameClock = () => textutils.formatTime(os.time("ingame"), true).padStart(5, "0");

const stamp = (text: string, tone: Colour): LogLine => ({
  at: os.epoch("utc"),
  text: `${gameClock()} ${text}`,
  tone,
});

/**
 * Adds a line to the event log (newest first), and prints it on the computer's screen unless the
 * board is drawn there (`echo` off).
 */
export const logTo = (state: SubscriptionRef.SubscriptionRef<State>, text: string, tone: Colour = "white") =>
  SubscriptionRef.modify(state, (current) => [
    current.echo,
    { ...current, log: [stamp(text, tone), ...current.log].slice(0, 30) },
  ]).pipe(
    Effect.flatMap((echo) =>
      echo
        ? Effect.sync(() => {
            print(`${gameClock()} ${text}`);
          })
        : Effect.void,
    ),
  );
