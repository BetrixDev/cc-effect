import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Decode from "../internal/decode.ts";
import { indexed } from "../internal/lua.ts";
import type { LuaValue } from "../internal/lua.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";

/** A tank's contents. tweaked.cc documents only the fluid's name and amount. */
export interface Tank {
  readonly tank: number;
  readonly name: string;
  /** In millibuckets. */
  readonly amount: number;
}

/** Moves fluid between this storage and another one on the same network. */
export interface FluidTransfer {
  /** At most this many millibuckets; as much as fits if not given. */
  readonly limit?: number | undefined;
  /** Only this fluid; any if not given. */
  readonly fluid?: string | undefined;
}

/** Fluid storage (`fluid_storage`): tanks from any mod. Every call yields a tick. */
export interface FluidStorage {
  readonly name: string;
  /** The non-empty tanks, in tank order. */
  readonly tanks: Effect.Effect<ReadonlyArray<Tank>, PeripheralFailure>;
  /** Moves fluid to `to` (a name, or a handle); the amount moved. */
  readonly push: (
    options: FluidTransfer & { readonly to: string | { readonly name: string } },
  ) => Effect.Effect<number, PeripheralFailure>;
  /** Moves fluid from `from` into this storage; the amount moved. */
  readonly pull: (
    options: FluidTransfer & { readonly from: string | { readonly name: string } },
  ) => Effect.Effect<number, PeripheralFailure>;
}

const MAX_LIMIT = 2_147_483_647;

const tankOf = ([tank, value]: readonly [number, LuaValue]): ReadonlyArray<Tank> =>
  Option.match(
    Option.all({
      name: Option.flatMap(Decode.record(value), (record) => Decode.string(record["name"])),
      amount: Option.flatMap(Decode.record(value), (record) => Decode.number(record["amount"])),
    }),
    { onNone: () => [], onSome: ({ name, amount }) => [{ tank, name, amount }] },
  );

const nameOf = (target: string | { readonly name: string }) => (typeof target === "string" ? target : target.name);

const transferArgs = (other: string, { limit, fluid }: FluidTransfer) =>
  fluid === undefined ? [other, limit ?? MAX_LIMIT] : [other, limit ?? MAX_LIMIT, fluid];

export const FluidStorage = kind(
  "fluid_storage",
  (device): FluidStorage => ({
    name: device.name,
    tanks: Effect.map(device.get(Decode.record, "tanks"), (tanks) => indexed(tanks).flatMap(tankOf)),
    push: (options) => device.get(Decode.number, "pushFluid", ...transferArgs(nameOf(options.to), options)),
    pull: (options) => device.get(Decode.number, "pullFluid", ...transferArgs(nameOf(options.from), options)),
  }),
);
