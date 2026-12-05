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
  const all = lists.flat();

  yield* Effect.log(
    `scanned ${inventories.length} inventories (${inventories.map((inventory) => inventory.name).join(", ")}): ${all.length} stacks`,
  );

  return all;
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

  const count = (item: string) =>
    storage.Count({ item: `minecraft:${item}` }).pipe(
      Effect.map((count) => `${count}`),
      Effect.catchTag("ItemNotFound", (error) => Effect.succeed(`ItemNotFound(${error.item})`)),
      Effect.flatMap((result) => Effect.log(`Count ${item} = ${result}`)),
    );

  yield* count("oak_log");

  yield* count("dirt");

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

const program = Effect.andThen(
  Effect.log(
    `role: ${role === "server" || role === "client" ? role : "server and client (modem-rpc.role not set)"}`,
  ),
  role === "server"
    ? Effect.andThen(Effect.log(`serving storage on channel ${CHANNEL}`), Layer.launch(Server))
    : role === "client"
      ? client
      : client.pipe(Effect.provide(Server)),
);

CcRuntime.runMain(program, { layer: Network.layer() });
