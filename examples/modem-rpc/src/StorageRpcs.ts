import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

/** The item isn't in storage. Crosses the modem as a typed error. */
export class ItemNotFound extends Schema.TaggedError<ItemNotFound, { readonly brand: unique symbol }>()(
  "ItemNotFound",
  { item: Schema.String },
) {}

/**
 * The storage computer's API, shared by the server and every client: `Count` of one item, or
 * `List` every stack as a stream.
 */
export const StorageRpcs = RpcGroup.make(
  Rpc.make("Count", {
    payload: { item: Schema.String },
    success: Schema.Int,
    error: ItemNotFound,
  }),
  Rpc.make("List", {
    success: Schema.Struct({ name: Schema.String, count: Schema.Int }),
    stream: true,
  }),
);
