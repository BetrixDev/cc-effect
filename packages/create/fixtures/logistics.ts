import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import {
  DisplayLink,
  Match,
  NixieTube,
  Packager,
  RedstoneRequester,
  StockTicker,
  TweakedController,
} from "../src/index.ts";
import { done, some, trace } from "./trace.ts";

const display = Effect.gen(function* () {
  const link = yield* Peripheral.find(DisplayLink);
  const nixie = yield* Peripheral.find(NixieTube);

  yield* trace("display size", link.size, ({ rows, columns }) => `${rows}x${columns}`);

  yield* trace("display show", link.show(["Stock", "Iron: 1000 ✓"]), done);

  yield* trace("display cursor", link.cursor, ({ x, y }) => `${x},${y}`);

  yield* trace("display setCursor(0, 1)", link.setCursor(0, 1), done);

  yield* trace("nixie text", nixie.setText("12", "red"), done);

  yield* trace("nixie signal", nixie.setSignal(undefined, { r: 255, blinkPeriod: 10 }), done);

  yield* trace("nixie bad signal", nixie.setSignal({ glowWidth: 9 }), done);
});

const stock = Effect.gen(function* () {
  const ticker = yield* Peripheral.find(StockTicker);

  yield* trace("stock", ticker.stock, (items) =>
    items.map(({ name, count }) => `${name}x${count}`).join(","),
  );

  yield* trace("detailedStock", ticker.detailedStock, (items) =>
    items.map(({ displayName, tags }) => `${displayName}#${tags.join("+")}`).join(","),
  );

  yield* trace("stockItem(2)", ticker.stockItem(2), (item) => some(item, ({ name }) => name));

  yield* trace(
    "request",
    ticker.request(
      "Home",
      { name: "iron_ingot", limit: 64 },
      { name: Match.glob("*_log"), tags: ["minecraft:logs"], count: Match.atLeast(16) },
    ),
    String,
  );

  yield* trace("request bad limit", ticker.request("Home", { name: "stone", limit: 0 }), String);

  yield* trace("payments", ticker.payments, (items) =>
    items.map(({ slot, name, count }) => `${slot}:${name}x${count}`).join(","),
  );
});

const packages = Effect.gen(function* () {
  const packager = yield* Peripheral.find(Packager);

  yield* trace("makePackage", packager.makePackage, String);

  yield* trace("makePackage again", packager.makePackage, String);

  const held = yield* packager.heldPackage;

  yield* trace("held", Effect.succeed(held), (box) => some(box, () => "some"));

  if (Option.isSome(held)) {
    const box = held.value;

    yield* trace("box editable", box.isEditable, String);

    yield* trace("box setAddress", Effect.andThen(box.setAddress("Mine"), box.address), String);

    yield* trace("box contents", box.contents, (items) =>
      items.map(({ name, count }) => `${name}x${count}`).join(","),
    );

    yield* trace("box order", box.order, (order) =>
      some(
        order,
        ({ id, isFinal, items, crafts }) =>
          `#${id} final=${isFinal} ${items.map(({ name, count }) => `${name}x${count}`).join(",")} ` +
          crafts
            .map(
              ({ count, recipe }) =>
                `${count}*[${recipe.map((square) => some(square, (name) => name)).join(",")}]`,
            )
            .join(" "),
      ),
    );

    yield* Effect.sleep("700 millis");

    yield* trace("box after it left", box.setAddress("Elsewhere"), done);
  }
});

const requester = Effect.gen(function* () {
  const block = yield* Peripheral.find(RedstoneRequester);

  yield* trace(
    "setItems",
    block.setItems(["minecraft:iron_ingot", false, { name: "minecraft:stick", count: 4 }]),
    done,
  );

  yield* trace(
    "setCraft",
    block.setCraft(2, [false, "minecraft:iron_ingot", false, false, "minecraft:stick"]),
    done,
  );

  yield* trace("setItems(10)", block.setItems(Array.from({ length: 10 }, () => "minecraft:dirt")), done);

  yield* trace("setItems(count 300)", block.setItems([{ name: "minecraft:dirt", count: 300 }]), done);

  yield* trace("requester items", block.items, (items) =>
    items.map(({ name, count }) => `${name}x${count}`).join(","),
  );

  yield* trace("requester mode", Effect.andThen(block.setMode("strict"), block.mode), String);
});

const controller = Effect.gen(function* () {
  const pad = yield* Peripheral.find(TweakedController);

  const uses = yield* Effect.forkChild(Stream.runCollect(Stream.take(pad.uses, 2)));

  yield* Effect.yieldNow;

  const presses = yield* Effect.forkChild(Stream.runCollect(Stream.take(pad.buttonEvents(), 2)));

  const states = yield* Stream.runCollect(Stream.take(pad.states(), 4));

  yield* trace("controller states", Effect.succeed(states), (values) =>
    values
      .map(
        ({ user, buttons, axes }) => `${some(user, () => "steve")}/${buttons.a}/${axes.leftX}/${axes.leftY}`,
      )
      .join(" "),
  );

  yield* trace("controller presses", Fiber.join(presses), (values) =>
    values.map(({ _tag, button }) => `${_tag} ${button}`).join(","),
  );

  yield* trace("controller uses", Fiber.join(uses), (values) =>
    values.map(({ _tag, player }) => `${_tag} ${some(player, (uuid) => uuid.slice(-1))}`).join(","),
  );

  yield* trace("controller button(a)", pad.button("a"), String);

  yield* trace("controller fullPrecision", pad.fullPrecision, String);
});

const program = Effect.gen(function* () {
  const packager = yield* Peripheral.find(Packager);

  const created = yield* Effect.forkChild(Stream.runCollect(Stream.take(packager.packages, 1)));

  yield* Effect.yieldNow;

  print("logistics ready");

  yield* display;

  yield* stock;

  yield* packages;

  yield* requester;

  yield* controller;

  yield* trace("package events", Fiber.join(created), (events) =>
    events.map((event) => event._tag).join(","),
  );

  print("logistics done");
});

CcRuntime.runMain(program);
