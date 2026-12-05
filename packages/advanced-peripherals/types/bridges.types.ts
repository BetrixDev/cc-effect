import { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import type { ApCooldown, ApError, MeBridge, RsBridge } from "../src/index.ts";
import { MeBridge as MeBridgeKind } from "../src/index.ts";

declare const me: MeBridge;
declare const rs: RsBridge;

export const chemicalsCraft = {
  me: false,
  rs: true,
} satisfies {
  me: "craft" extends keyof MeBridge["chemicals"] ? true : false;
  rs: "craft" extends keyof RsBridge["chemicals"] ? true : false;
};

export const cpus = {
  me: true,
  rs: false,
} satisfies {
  me: "craftingCpus" extends keyof MeBridge ? true : false;
  rs: "craftingCpus" extends keyof RsBridge ? true : false;
};

export const onCpu = me.items.craft("minecraft:iron_ingot", { cpu: "Main CPU" });

// @ts-expect-error RS crafts take no options
export const rsCpu = rs.items.craft("minecraft:iron_ingot", { cpu: "Main CPU" });

export const handled: Effect.Effect<number, Peripheral.PeripheralFailure> = me.items.storage.pipe(
  Effect.map((usage) => usage.used),
  Effect.catchTags({
    ApError: (error: ApError) => Effect.die(error.reason),
    ApCooldown: (error: ApCooldown) => Effect.die(error.operation),
  }),
);

export class Storage extends Peripheral.Service<Storage>()("Storage", MeBridgeKind) {}
