import type { Snapshot } from "../domain/inventory.ts";
import type { Kind } from "../domain/kinds.ts";
import type { Rule } from "../domain/rules.ts";
import type { Status } from "../domain/status.ts";
import type { Colour } from "./segments.ts";

/** A rule as the board shows it. */
export interface RuleLine {
  readonly rule: Rule;
  readonly name: string;
  readonly count: number;
  readonly status: Status;
}

/** A crafting job as the board shows it: one Storage Brain started (`by`), or anyone's. */
export interface JobLine {
  readonly kind: Kind;
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  readonly progress: number | undefined;
  readonly by: string | undefined;
}

/** A line of the event log. */
export interface LogLine {
  readonly at: number;
  readonly text: string;
  readonly tone: Colour;
}

/** A pairing code on show: whoever types it in chat becomes the owner, or an admin. */
export interface Pairing {
  readonly code: string;
  readonly role: "owner" | "admin";
  readonly expiresAt: number;
}

/** What `!show` asked the monitor to show; `seq` changes with every `!show`. */
export interface Shown {
  readonly kind: Kind | undefined;
  readonly filter: string;
  readonly seq: number;
}

/** Everything the board draws, as of `now` (ms since the epoch). */
export interface Report {
  readonly now: number;
  readonly clock: string;
  readonly snapshot: Snapshot | undefined;
  readonly problem: string | undefined;
  readonly rates: ReadonlyMap<string, number>;
  readonly rules: ReadonlyArray<RuleLine>;
  readonly jobs: ReadonlyArray<JobLine>;
  readonly recent: ReadonlyArray<LogLine>;
  readonly log: ReadonlyArray<LogLine>;
  readonly automation: boolean;
  readonly pairing: Pairing | undefined;
  readonly shown: Shown;
}
