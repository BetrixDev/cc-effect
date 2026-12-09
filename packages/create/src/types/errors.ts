import type { Peripheral } from "@cc-effect/cc";
import * as Data from "effect/Data";

/**
 * Why a Create call failed, as Create words it: the errors its peripherals throw, by block
 * (station, signal, Display Link, table cloth, package), or anything else Create may add
 * (`string`).
 */
export type CreateReason =
  | "station is not connected to a track"
  | "there is no train present"
  | "station must be in assembly mode"
  | "station must not be in assembly mode"
  | "failed to assemble train"
  | "failed to enter assembly mode"
  | "failed to exit assembly mode"
  | "could not disassemble train"
  | "could not set station name"
  | "train doesn't have a schedule"
  | "Schedule must have at least one entry"
  | "no signal"
  | "cursor position must be larger then 0"
  | "TableCloth is not a shop!"
  | "Tablecloth isn't empty."
  | "Package is not editable"
  | (string & {});

/** A Create peripheral threw one of its own errors. */
export class CreateError extends Data.TaggedError("CreateError")<{
  readonly peripheral: string;
  readonly method: string;
  readonly reason: CreateReason;
}> {}

/**
 * An argument Create would refuse, caught before the call: a value out of range, a slot list that
 * is too long, an unknown item name.
 */
export class CreateInvalidArgument extends Data.TaggedError("CreateInvalidArgument")<{
  readonly peripheral: string;
  readonly method: string;
  readonly message: string;
}> {}

/** What a call on a Create peripheral can fail with. */
export type CreateFailure = Peripheral.PeripheralFailure | CreateError | CreateInvalidArgument;
