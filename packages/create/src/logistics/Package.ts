import type { ItemDetail, Stack } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import type { CreateFailure } from "../types/errors.ts";
import type { ItemCount } from "../types/items.ts";

/** A crafting step of an order: `count` crafts of a 3x3 recipe, `None` for an empty square. */
export interface OrderCraft {
  readonly count: number;
  readonly recipe: ReadonlyArray<Option.Option<string>>;
}

/** The order a package belongs to, when it was sent for a request. */
export interface PackageOrder {
  readonly id: number;
  /** Which package of the order this is, from 1. */
  readonly index: number;
  /** The order's last package. */
  readonly isFinal: boolean;
  /** Which link of a chained order this is, from 1. */
  readonly linkIndex: number;
  readonly isFinalLink: boolean;
  /** Everything the whole order asked for. */
  readonly items: ReadonlyArray<ItemCount>;
  readonly crafts: ReadonlyArray<OrderCraft>;
}

/**
 * A package (a cardboard box), as a packager, frogport or postbox hands it over. Only the package a
 * packager is still holding can be readdressed; `isEditable` says whether this one is.
 */
export interface Package {
  readonly address: Effect.Effect<string, CreateFailure>;
  readonly isEditable: Effect.Effect<boolean, CreateFailure>;
  /** Fails with `CreateError` "Package is not editable" once it has left the packager. */
  readonly setAddress: (address: string) => Effect.Effect<void, CreateFailure>;
  readonly contents: Effect.Effect<ReadonlyArray<Stack>, CreateFailure>;
  readonly item: (slot: number) => Effect.Effect<Option.Option<ItemDetail>, CreateFailure>;
  /** `None` for a package that isn't part of an order. */
  readonly order: Effect.Effect<Option.Option<PackageOrder>, CreateFailure>;
}

/**
 * A package being made, sent or received, by a packager, frogport, postbox or repackager.
 * `Repackaged` is a repackager putting `count` packages of an order back together.
 */
export type PackageEvent =
  | { readonly _tag: "Created"; readonly package: Package }
  | { readonly _tag: "Sent"; readonly package: Package }
  | { readonly _tag: "Received"; readonly package: Package }
  | { readonly _tag: "Repackaged"; readonly package: Package; readonly count: number };
