import { Events } from "@cc-effect/cc";
import type { Lua, Peripheral } from "@cc-effect/cc";
import * as Data from "effect/Data";
import type * as Duration from "effect/Duration";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type { Stack } from "../types/stacks.ts";

/** A crafting job's state, from one look at it. */
export interface CraftingStatus {
  /** The bridge's id for the job, as in its crafting events. */
  readonly id: number;
  readonly calculationStarted: boolean;
  /** The calculation failed: missing items, or nothing to craft it with. */
  readonly calculationFailed: boolean;
  readonly craftingStarted: boolean;
  readonly done: boolean;
  readonly canceled: boolean;
  /** Something went wrong; `message` says what. */
  readonly failed: boolean;
  /** The last status AP reported: `CALCULATION_STARTED`, `CRAFTING_STARTED`, `MISSING_ITEMS`, ... */
  readonly message: Option.Option<string>;
  /** How many items the job crafts in all, and how many it has; `-1` before it starts (AE2). */
  readonly totalItems: number;
  readonly progress: number;
}

/** A crafting job ended without its result. */
export class CraftingFailed extends Data.TaggedError("CraftingFailed")<{
  readonly bridge: string;
  readonly id: number;
  /** AP's status: `MISSING_ITEMS`, `NOT_CRAFTABLE`, `JOB_CANCELED`, `UNKNOWN_ERROR`, ... */
  readonly reason: string;
  /** For `MISSING_ITEMS`: what is missing. */
  readonly missing: ReadonlyArray<Stack>;
}> {}

/** A crafting status event from a bridge: `ae_crafting` (ME) or `rs_crafting` (RS). */
export interface CraftingEvent {
  readonly id: number;
  readonly error: boolean;
  readonly message: string;
}

/** A crafting job a bridge started: its state, what it uses, and waiting for it. */
export interface CraftingJob {
  readonly id: number;
  /** The bridge that runs it. */
  readonly bridge: string;
  readonly status: Effect.Effect<CraftingStatus, Peripheral.PeripheralCallError>;
  /** What was asked for, and how many. */
  readonly requested: Effect.Effect<Option.Option<Stack>, Peripheral.PeripheralCallError>;
  /** Items the calculation found missing. */
  readonly missing: Effect.Effect<ReadonlyArray<Stack>, Peripheral.PeripheralCallError>;
  /** Items the job takes from storage. */
  readonly used: Effect.Effect<ReadonlyArray<Stack>, Peripheral.PeripheralCallError>;
  /** Items the job crafts along the way. */
  readonly emitted: Effect.Effect<ReadonlyArray<Stack>, Peripheral.PeripheralCallError>;
  /** What the job finally makes. */
  readonly output: Effect.Effect<Option.Option<Stack>, Peripheral.PeripheralCallError>;
  /** Cancels the job: whether it was running to cancel. */
  readonly cancel: Effect.Effect<boolean, Peripheral.PeripheralCallError>;
  /**
   * Waits for the job to end: its final status once done, or `CraftingFailed` if the calculation or
   * crafting fails or it is canceled. Follows the bridge's crafting events, and looks at the job
   * every `poll` (default 2 seconds) in case one was missed.
   */
  readonly await: (options?: {
    readonly poll?: Duration.Input | undefined;
  }) => Effect.Effect<CraftingStatus, CraftingFailed | Peripheral.PeripheralCallError>;
}

/** A crafting task running on the storage system. */
export interface CraftingTask {
  /** The storage system's id for the task. */
  readonly id: Option.Option<string>;
  /** The bridge's job id, if a bridge started it (`craftingJob(id)` gets the job). */
  readonly jobId: Option.Option<number>;
  readonly resource: Option.Option<Stack>;
  readonly quantity: number;
  readonly crafted: Option.Option<number>;
  /** 0 to 1. */
  readonly completion: Option.Option<number>;
  readonly raw: Lua.LuaRecord;
}

/** Crafting events of `prefix` (`ae` or `rs`): `<prefix>_crafting`. */
export const craftingEvents = (prefix: "ae" | "rs"): Stream.Stream<CraftingEvent> =>
  Events.stream(`${prefix}_crafting`).pipe(
    Stream.flatMap(([, error, id, message]) =>
      Stream.fromIterable(
        typeof id === "number"
          ? [{ id, error: error === true, message: typeof message === "string" ? message : "" }]
          : [],
      ),
    ),
  );
