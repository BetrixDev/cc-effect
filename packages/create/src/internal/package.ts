import { Lua, Peripheral, Raw } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type { OrderCraft, Package, PackageEvent, PackageOrder } from "../logistics/Package.ts";
import type { CreateDevice } from "./call.ts";
import { classify } from "./call.ts";
import { detail, itemCounts, slots } from "./items.ts";

type Fn<A> = (this: void, ...args: ReadonlyArray<unknown>) => A;

interface LuaOrder {
  readonly getOrderID: Fn<number>;
  readonly getIndex: Fn<number>;
  readonly isFinal: Fn<boolean>;
  readonly getLinkIndex: Fn<number>;
  readonly isFinalLink: Fn<boolean>;
  readonly list: Fn<Lua.LuaValue>;
  readonly getCrafts: Fn<Lua.LuaValue>;
}

interface LuaPackage {
  readonly getAddress: Fn<string>;
  readonly setAddress: Fn<void>;
  readonly isEditable: Fn<boolean>;
  readonly list: Fn<Lua.LuaValue>;
  readonly getItemDetail: Fn<Lua.LuaValue>;
  readonly getOrderData: Fn<LuaOrder | undefined>;
}

const isLuaPackage = (value: Lua.LuaValue | LuaPackage): value is LuaPackage =>
  typeof value === "object" && typeof value["getAddress"] === "function";

const squares = (recipe: Lua.LuaRecord) => {
  const result: Array<Option.Option<string>> = [];

  for (let index = 1; index <= 9; index++) {
    result.push(Lua.string(recipe[index]));
  }

  return result;
};

const craft: Lua.Decoder<OrderCraft> = (value) =>
  Option.all({
    count: Lua.field("count", Lua.number)(value),
    recipe: Option.map(Lua.field("recipe", Lua.record)(value), squares),
  });

const crafts = Lua.array(craft);

const orderOf = (order: LuaOrder): Option.Option<PackageOrder> =>
  Option.all({
    items: Option.orElseSome(itemCounts(order.list()), () => []),
    crafts: Option.orElseSome(crafts(order.getCrafts()), () => []),
  }).pipe(
    Option.map(({ items, crafts: steps }) => ({
      id: order.getOrderID(),
      index: order.getIndex(),
      isFinal: order.isFinal(),
      linkIndex: order.getLinkIndex(),
      isFinalLink: order.isFinalLink(),
      items,
      crafts: steps,
    })),
  );

const wrap = (peripheral: string, box: LuaPackage): Package => {
  const run = <A>(method: string, f: () => A) =>
    Raw.call(f).pipe(
      Effect.mapError((error) =>
        classify(new Peripheral.PeripheralCallError({ peripheral, method, message: error.message })),
      ),
    );

  const decoded = <A>(method: string, f: () => Lua.LuaValue, decode: Lua.Decoder<A>) =>
    Effect.flatMap(run(method, f), (value) =>
      Effect.fromOption(decode(value)).pipe(
        Effect.mapError(
          () =>
            new Peripheral.PeripheralCallError({
              peripheral,
              method,
              message: `unexpected result: ${Lua.show(value)}`,
            }),
        ),
      ),
    );

  return {
    address: run("getAddress", () => box.getAddress()),
    isEditable: run("isEditable", () => box.isEditable()),
    setAddress: (address) => run("setAddress", () => box.setAddress(address)),
    contents: decoded("list", () => box.list(), slots),
    item: (slot) => decoded("getItemDetail", () => box.getItemDetail(slot), detail),
    order: run("getOrderData", () => {
      const order = box.getOrderData();

      return order === undefined ? Option.none() : orderOf(order);
    }),
  };
};

/** The package a call or event gave, as a `Package`; `None` for anything else. */
export const packageOf = (peripheral: string, value: Lua.LuaValue | LuaPackage): Option.Option<Package> =>
  isLuaPackage(value) ? Option.some(wrap(peripheral, value)) : Option.none();

const tags = {
  package_created: "Created",
  package_sent: "Sent",
  package_received: "Received",
} as const;

/** The package events `names` of a block, as `PackageEvent`s. */
export const packageEvents = (
  device: CreateDevice,
  names: ReadonlyArray<keyof typeof tags>,
): Stream.Stream<PackageEvent> =>
  Stream.mergeAll(
    names.map((name) =>
      device
        .events(name)
        .pipe(
          Stream.flatMap(([box]) =>
            Stream.fromIterable(
              Option.toArray(
                Option.map(packageOf(device.name, box), (pkg): PackageEvent => ({
                  _tag: tags[name],
                  package: pkg,
                })),
              ),
            ),
          ),
        ),
    ),
    { concurrency: "unbounded" },
  );

/** A repackager's `package_repackaged` events. */
export const repackagedEvents = (device: CreateDevice): Stream.Stream<PackageEvent> =>
  device
    .events("package_repackaged")
    .pipe(
      Stream.flatMap(([box, count]) =>
        Stream.fromIterable(
          Option.toArray(
            Option.map(packageOf(device.name, box), (pkg): PackageEvent => ({
              _tag: "Repackaged",
              package: pkg,
              count: typeof count === "number" ? count : 0,
            })),
          ),
        ),
      ),
    );
