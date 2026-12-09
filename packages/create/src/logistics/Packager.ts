import type { ItemDetail, Stack } from "@cc-effect/cc";
import { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import type * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import { detail, slots } from "../internal/items.ts";
import { packageEvents, packageOf, repackagedEvents } from "../internal/package.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { Package, PackageEvent } from "./Package.ts";

/**
 * A Packager (`Create_Packager`): boxes up the inventory behind it. Its address comes from a sign
 * on it, unless a computer sets one; that address is forgotten whenever a computer attaches or
 * detaches.
 */
export interface Packager {
  readonly name: string;
  /** Packs what it can; `false` if it is still holding a package, or found nothing to pack. */
  readonly makePackage: Effect.Effect<boolean, CreateFailure>;
  /** The package it is holding, ready to readdress, if any. */
  readonly heldPackage: Effect.Effect<Option.Option<Package>, CreateFailure>;
  readonly address: Effect.Effect<string, CreateFailure>;
  /** Addresses new packages; `undefined` goes back to the sign's address. */
  readonly setAddress: (address?: string) => Effect.Effect<void, CreateFailure>;
  /** The inventory it packs from. */
  readonly contents: Effect.Effect<ReadonlyArray<Stack>, CreateFailure>;
  readonly item: (slot: number) => Effect.Effect<Option.Option<ItemDetail>, CreateFailure>;
  /** Packages it makes (`Created`) and unpacks into its inventory (`Received`). */
  readonly packages: Stream.Stream<PackageEvent>;
}

/**
 * A Re-Packager (`Create_Repackager`): a packager that also puts the packages of an order back
 * together (`Repackaged` events).
 */
export type Repackager = Packager;

const held = (device: CreateDevice) =>
  Effect.map(device.call("getPackage"), ([box]) => packageOf(device.name, box));

const packager = (device: CreateDevice, packages: Stream.Stream<PackageEvent>): Packager => ({
  name: device.name,
  makePackage: device.get(Lua.boolean, "makePackage"),
  heldPackage: held(device),
  address: device.get(Lua.string, "getAddress"),
  setAddress: (address) =>
    address === undefined ? device.run("setAddress") : device.run("setAddress", address),
  contents: device.get(slots, "list"),
  item: (slot) => device.get(detail, "getItemDetail", slot),
  packages,
});

export const Packager = createKind("Create_Packager", (device): Packager =>
  packager(device, packageEvents(device, ["package_created", "package_received"])),
);

export const Repackager = createKind("Create_Repackager", (device): Repackager =>
  packager(
    device,
    Stream.merge(packageEvents(device, ["package_created", "package_received"]), repackagedEvents(device)),
  ),
);
