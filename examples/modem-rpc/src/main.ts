import { CcRuntime, Inventory, Modem, ModemRpc, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcServer from "effect/rpc/RpcServer";
import { ItemNotFound, StorageRpcs } from "./StorageRpcs.ts";

const CHANNEL = 100;

class Network extends Peripheral.Service<Network>()("Network", Modem) {}

const stacks = Effect.gen(function* () {
  const inventories = yield* Peripheral.findAll(Inventory);
  const lists = yield* Effect.forEach(inventories, (inventory) => inventory.list);

  return lists.flat();
}).pipe(Effect.orDie);

const StorageHandlers = StorageRpcs.toLayer(
  Effect.succeed(
    StorageRpcs.of({
      Count: ({ item }) =>
        Effect.gen(function* () {
          const all = yield* stacks;

          const count = all
            .filter((stack) => stack.name === item)
            .reduce((sum, stack) => sum + stack.count, 0);

          return count > 0 ? count : yield* new ItemNotFound({ item });
        }),
      List: () =>
        Stream.unwrap(Effect.map(stacks, Stream.fromIterable)).pipe(
          Stream.map((stack) => ({ name: stack.name, count: stack.count })),
        ),
    }),
  ),
);

const Server = RpcServer.layer(StorageRpcs).pipe(
  Layer.provide(StorageHandlers),
  Layer.provide(ModemRpc.layerServer({ modem: Network, channel: CHANNEL })),
);

const client = Effect.gen(function* () {
  const storage = yield* RpcClient.make(StorageRpcs);

  const logs = yield* storage.Count({ item: "minecraft:oak_log" });

  yield* Effect.log(`Count oak_log = ${logs}`);

  const dirt = yield* storage.Count({ item: "minecraft:dirt" }).pipe(
    Effect.map((count) => `${count}`),
    Effect.catchTag("ItemNotFound", (error) => Effect.succeed(`ItemNotFound(${error.item})`)),
  );

  yield* Effect.log(`Count dirt = ${dirt}`);

  yield* storage.List().pipe(Stream.runForEach((stack) => Effect.log(`List ${stack.name} x${stack.count}`)));

  yield* Effect.log("rpc done");
}).pipe(
  Effect.timeoutOrElse({
    duration: "10 seconds",
    orElse: () => Effect.logError(`no storage server answered on channel ${CHANNEL}`),
  }),
  Effect.scoped,
  Effect.provide(ModemRpc.layerClient({ modem: Network, channel: CHANNEL })),
);

const role = settings.get("modem-rpc.role") as unknown;

const program =
  role === "server"
    ? Effect.andThen(Effect.log(`serving storage on channel ${CHANNEL}`), Layer.launch(Server))
    : role === "client"
      ? client
      : client.pipe(Effect.provide(Server));

CcRuntime.runMain(program, { layer: Network.layer() });
