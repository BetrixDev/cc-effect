import * as Data from "effect/Data";

/**
 * Why an Advanced Peripherals call failed, as AP reports it: one of AP's status constants, a
 * message of a peripheral's own, or anything else AP may add (`string`). Listed by peripheral:
 * storage systems, Inventory Manager, Chat Box, Environment Detector, scanners, NBT Storage, fuel.
 */
export type ApReason =
  | "NOT_CONNECTED"
  | "NOT_FOUND"
  | "NOT_CRAFTABLE"
  | "MISSING_ITEMS"
  | "UNKNOWN_ERROR"
  | "NO_FILTER"
  | "NO_PATTERN_FOUND"
  | "EMPTY_FILTER"
  | "INVENTORY_NOT_FOUND"
  | "ITEM_NOT_FOUND"
  | "FLUID_NOT_FOUND"
  | "CHEMICAL_NOT_FOUND"
  | "NO_VALID_FILTER_TYPE"
  | `ADDON_NOT_LOADED_${string}`
  | `CPU_NOT_FOUND_${string}`
  | "INVENTORY_FROM_INVALID"
  | "INVENTORY_TO_INVALID"
  | "NOT_SAME_DIMENSION"
  | "Message is too long"
  | "incorrect json"
  | "incorrect json for message"
  | "incorrect json for title"
  | "incorrect player name/uuid"
  | "player_not_online"
  | "not_allowed_in_dimension"
  | "Radius is exceed max value"
  | "Radius exceeds max value"
  | "JSON size is bigger than allowed"
  | "Not enough fuel for operation"
  | "This peripheral has no fuel at all"
  | (string & {});

/** An Advanced Peripherals method returned a failure (`nil, reason`, or a value with a reason). */
export class ApError extends Data.TaggedError("ApError")<{
  readonly peripheral: string;
  readonly method: string;
  readonly reason: ApReason;
}> {}

/**
 * A rate-limited operation (a Chat Box message, a Geo Scanner or Environment Detector scan) is on
 * cooldown: retry it later, e.g. `Effect.retry({ while: (e) => e._tag === "ApCooldown", schedule })`.
 */
export class ApCooldown extends Data.TaggedError("ApCooldown")<{
  readonly peripheral: string;
  readonly method: string;
  /** AP's name for the operation, e.g. `chatMessage`, `scanBlocks`. */
  readonly operation: string;
}> {}
