import type { Peripheral } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import type { CraftingEvent, CraftingJob, CraftingTask } from "./CraftingJob.ts";
import type { ApFailure } from "../internal/call.ts";
import type { Pattern, PatternFilter } from "./patterns.ts";
import type { Side } from "../types/common.ts";

/** Where to move to or from: a side of the bridge, or a peripheral (by name or handle) on its network. */
export type Target = Side | string | { readonly name: string };

/** How much a storage system holds: items, or millibuckets for fluids and chemicals. */
export interface StorageUsage {
  readonly total: number;
  readonly used: number;
  readonly available: number;
}

/** The FE (RS) or AE (ME) a storage system has, and uses per tick. */
export interface Energy {
  readonly stored: number;
  readonly capacity: number;
  readonly usage: number;
}

/** One type of resource in a storage system. */
export interface Resources<S, F> {
  /** The stack matching `filter` in storage, with its total count; `None` if there is none. */
  readonly get: (filter: F) => Effect.Effect<Option.Option<S>, ApFailure>;
  /** Every stack in storage, or every one matching `filter`. */
  readonly list: (filter?: F) => Effect.Effect<ReadonlyArray<S>, ApFailure>;
  /** Moves some into storage from `from` (default 64 items, 1000 mB): how many moved. */
  readonly import: (filter: F, from: Target) => Effect.Effect<number, ApFailure>;
  /** Moves some out of storage to `to` (default 64 items, 1000 mB): how many moved. */
  readonly export: (filter: F, to: Target) => Effect.Effect<number, ApFailure>;
  readonly storage: Effect.Effect<StorageUsage, ApFailure>;
  /** What storage outside the system (storage buses, external storage) holds. */
  readonly externalStorage: Effect.Effect<StorageUsage, ApFailure>;
  /** Whether the system has a pattern that makes it. */
  readonly isCraftable: (filter: F) => Effect.Effect<boolean, ApFailure>;
  /** Whether a crafting task is making it. */
  readonly isCrafting: (filter: F) => Effect.Effect<boolean, ApFailure>;
  /** Cancels every crafting task making it: how many were canceled. */
  readonly cancelCrafting: (filter: F) => Effect.Effect<number, ApFailure>;
}

/** Resources the system can craft. */
export interface CraftableResources<S, F, CraftOptions = never> extends Resources<S, F> {
  /** Every stack (or every one matching `filter`) the system has a pattern for. */
  readonly craftable: (filter?: F) => Effect.Effect<ReadonlyArray<S>, ApFailure>;
  /** Starts crafting `filter.count` (default 64 items, 1000 mB). */
  readonly craft: (filter: F, options?: CraftOptions) => Effect.Effect<CraftingJob, ApFailure>;
}

/** What ME and RS Bridges share. */
export interface StorageBridge {
  readonly name: string;
  /** Whether the bridge is connected to a running network. Most calls fail with `NOT_CONNECTED` if not. */
  readonly isConnected: Effect.Effect<boolean, Peripheral.PeripheralFailure>;
  /** Whether the network has power. */
  readonly isOnline: Effect.Effect<boolean, ApFailure>;
  readonly energy: Effect.Effect<Energy, ApFailure>;
  /** Every pattern in the system. */
  readonly patterns: Effect.Effect<ReadonlyArray<Pattern>, ApFailure>;
  /** The first pattern matching `filter`; `None` if there is none. */
  readonly pattern: (filter: PatternFilter) => Effect.Effect<Option.Option<Pattern>, ApFailure>;
  /** The crafting tasks running on the system. */
  readonly craftingTasks: Effect.Effect<ReadonlyArray<CraftingTask>, ApFailure>;
  /** A job this bridge started, by id; `None` once AP has forgotten it (5 minutes after it ends). */
  readonly craftingJob: (id: number) => Effect.Effect<Option.Option<CraftingJob>, ApFailure>;
  /** This bridge type's crafting events (`ae_crafting` or `rs_crafting`), from every such bridge. */
  readonly craftingEvents: Stream.Stream<CraftingEvent>;
}
