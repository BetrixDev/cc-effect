import { Lua } from "@cc-effect/cc";
import type { ItemDetail, Stack } from "@cc-effect/cc";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import { detail, slots } from "../internal/items.ts";
import { packageEvents } from "../internal/package.ts";
import type { CreateFailure } from "../types/errors.ts";
import type { PackageEvent } from "./Package.ts";

/** Whether a port only sends packages, or takes in those addressed to it too. */
export type PortMode = "send" | "sendReceive";

/** A Frogport (`Create_Frogport`) or Postbox (`Create_Postbox`): where packages leave and arrive. */
export interface PackagePort {
  readonly name: string;
  /** The address packages must have to be taken in; a glob (`*`). */
  readonly address: Effect.Effect<string, CreateFailure>;
  readonly setAddress: (address: string) => Effect.Effect<void, CreateFailure>;
  /** `None` when it isn't linked to a chain conveyor or station. */
  readonly mode: Effect.Effect<Option.Option<PortMode>, CreateFailure>;
  /** `false` when it isn't linked to anything. */
  readonly setMode: (mode: PortMode) => Effect.Effect<boolean, CreateFailure>;
  /** Its own inventory of packages. */
  readonly contents: Effect.Effect<ReadonlyArray<Stack>, CreateFailure>;
  readonly item: (slot: number) => Effect.Effect<Option.Option<ItemDetail>, CreateFailure>;
  /** Packages it sends and receives. */
  readonly packages: Stream.Stream<PackageEvent>;
}

const mode: Lua.Decoder<Option.Option<PortMode>> = (value) => {
  if (value === undefined) {
    return Option.some(Option.none());
  }

  return Option.map(Lua.literal("send", "send_recieve")(value), (config) =>
    Option.some(config === "send" ? "send" : "sendReceive"),
  );
};

const port = (device: CreateDevice): PackagePort => ({
  name: device.name,
  address: device.get(Lua.string, "getAddress"),
  setAddress: (address) => device.run("setAddress", address),
  mode: device.get(mode, "getConfiguration"),
  setMode: (value) => device.get(Lua.boolean, "setConfiguration", value === "send" ? "send" : "send_recieve"),
  contents: device.get(slots, "list"),
  item: (slot) => device.get(detail, "getItemDetail", slot),
  packages: packageEvents(device, ["package_sent", "package_received"]),
});

export const Frogport = createKind("Create_Frogport", port);

export const Postbox = createKind("Create_Postbox", port);
