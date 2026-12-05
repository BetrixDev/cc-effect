import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import type { Kind } from "./kind.ts";
import { find, wrap } from "./lookup.ts";
import type { FindOptions } from "./lookup.ts";

/**
 * Makes a kind of peripheral a service, for programs that take "which peripheral" as
 * configuration (and tests that swap in a double):
 *
 * ```ts
 * class Storage extends Peripheral.Service<Storage>()("Storage", Inventory) {}
 *
 * Storage.layer({ name: "minecraft:barrel_2" }) // or Storage.layer() for the first one found
 * ```
 */
export const Service =
  <Self>() =>
  <const Key extends string, A>(key: Key, kind: Kind<A>) => {
    const Base = Context.Service<Self, A>()(key);

    return class extends Base {
      static readonly layer = (options?: FindOptions & { readonly name?: string | undefined }) =>
        Layer.effect(Base, options?.name === undefined ? find(kind, options) : wrap(kind, options.name));
    };
  };
