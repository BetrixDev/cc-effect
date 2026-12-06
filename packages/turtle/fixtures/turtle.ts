import { CcRuntime } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { Turtle, TurtleSim } from "../src/index.ts";

const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

interface Failure {
  readonly _tag: string;
  readonly message?: string;
  readonly item?: string | undefined;
  readonly moved?: number;
}

const describe = (error: Failure) => {
  const parts = [error._tag];

  if (error.moved !== undefined) {
    parts.push(`moved=${error.moved}`);
  }

  for (const extra of [error.message ?? "", error.item ?? ""]) {
    if (extra !== "") {
      parts.push(extra);
    }
  }

  return parts.join(" ");
};

const trace = <A, E extends Failure, R>(
  label: string,
  effect: Effect.Effect<A, E, R>,
  show: (value: A) => string,
) =>
  effect.pipe(
    Effect.map((value) => `ok ${show(value)}`),
    Effect.catch((error) => Effect.succeed(`error ${describe(error)}`)),
    Effect.flatMap((line) => record(`${label}: ${line}`)),
  );

const done = () => "done";

const some = <A>(option: Option.Option<A>, show: (value: A) => string) =>
  Option.match(option, { onNone: () => "none", onSome: show });

const mine = TurtleSim.make({
  fuel: 0,
  equipped: { right: "minecraft:diamond_pickaxe" },
  inventory: [
    { slot: 1, name: "minecraft:coal", count: 4 },
    { slot: 3, name: "minecraft:torch", count: 8 },
  ],
  blocks: [
    { x: 0, y: 0, z: -1, name: "minecraft:stone", drops: [{ name: "minecraft:cobblestone", count: 1 }] },
    { x: 0, y: 0, z: -2, name: "minecraft:stone", drops: [{ name: "minecraft:cobblestone", count: 1 }] },
    { x: 0, y: 0, z: -3, name: "minecraft:stone", drops: [{ name: "minecraft:cobblestone", count: 1 }] },
    { x: 0, y: 0, z: -5, name: "minecraft:bedrock", unbreakable: true },
    { x: 0, y: 0, z: 1, name: "minecraft:chest", inventory: { size: 2 } },
  ],
  entities: [{ x: 1, y: 0, z: -4, name: "minecraft:zombie" }],
});

const tunnel = Effect.gen(function* () {
  const turtle = yield* Turtle;

  for (;;) {
    yield* turtle.dig();

    yield* turtle.forward();
  }
});

const mining = Effect.gen(function* () {
  const turtle = yield* Turtle;

  yield* trace("fuel", turtle.fuel, String);

  yield* trace("up without fuel", turtle.up(), done);

  yield* trace("refuel until 100", turtle.refuel({ until: 100 }), String);

  yield* trace("coal left", turtle.count("minecraft:coal"), String);

  yield* trace("dig", turtle.dig(), String);

  yield* trace("dig air", turtle.dig("up"), String);

  yield* trace("forward 3", turtle.forward(3), done);

  yield* trace("tunnel", tunnel, done);

  yield* trace("inspect", turtle.inspect(), (block) => some(block, (found) => found.name));

  yield* trace("cobblestone", turtle.count("minecraft:cobblestone"), String);

  yield* trace("place torch up", turtle.place("up", { item: "minecraft:torch" }), done);

  yield* trace("inspect up", turtle.inspect("up"), (block) => some(block, (found) => found.name));

  yield* trace("place glass", turtle.place("down", { item: "minecraft:glass" }), done);

  yield* trace("attack nothing", turtle.attack(), String);

  yield* turtle.turnRight;

  yield* trace("attack zombie", turtle.attack(), String);

  yield* trace("attack again", turtle.attack(), String);

  yield* trace("attack with left", turtle.attack("front", { tool: "left" }), String);

  yield* trace("back to the chest", Effect.andThen(turtle.turnRight, turtle.forward(4)), done);

  yield* trace("drop cobblestone", turtle.drop("front", { item: "minecraft:cobblestone" }), String);

  yield* trace("drop torches", turtle.drop("front", { item: "minecraft:torch", count: 5 }), String);

  yield* trace("drop coal", turtle.drop("front", { item: "minecraft:coal" }), String);

  yield* trace("suck", turtle.suck("front", { count: 2 }), String);

  yield* trace("list", turtle.list, (stacks) =>
    stacks.map((stack) => `${stack.slot}:${stack.name}x${stack.count}`).join(","),
  );

  yield* trace("chest", mine.itemsAt({ x: 0, y: 0, z: 1 }), (items) =>
    items.map((item) => `${item.name}x${item.count}`).join(","),
  );

  yield* trace("where", mine.snapshot, (snapshot) => {
    const { x, y, z } = snapshot.position;

    return `${x},${y},${z} ${snapshot.facing} fuel=${snapshot.fuel}`;
  });
});

const inventory = TurtleSim.make({
  fuel: "unlimited",
  equipped: { right: "minecraft:diamond_pickaxe" },
  inventory: [
    { slot: 2, name: "minecraft:oak_log", count: 3 },
    { slot: 5, name: "minecraft:dirt", count: 10 },
    { slot: 9, name: "minecraft:dirt", count: 60 },
    { slot: 12, name: "minecraft:stick", count: 1 },
  ],
  items: { "minecraft:oak_log": { tags: ["minecraft:logs"] } },
  position: { x: 0, y: 319, z: 0 },
});

const inventoryChecks = Effect.gen(function* () {
  const turtle = yield* Turtle;

  yield* trace("unlimited fuel", turtle.fuel, (fuel) => (fuel === Infinity ? "unlimited" : String(fuel)));

  yield* trace("find #minecraft:logs", turtle.find("#minecraft:logs"), (found) =>
    some(found, (stack) => `slot ${stack.slot}`),
  );

  yield* trace("find #minecraft:planks", turtle.find("#minecraft:planks"), (found) =>
    some(found, (stack) => `slot ${stack.slot}`),
  );

  yield* trace("compact", Effect.andThen(turtle.compact, turtle.list), (stacks) =>
    stacks.map((stack) => `${stack.slot}:${stack.count}`).join(","),
  );

  yield* trace("transfer", turtle.transfer({ from: 2, to: 16, count: 2 }), String);

  yield* trace("transfer onto dirt", turtle.transfer({ from: 16, to: 5 }), String);

  yield* trace("equip dirt", turtle.equip("left", { item: "minecraft:dirt" }), done);

  yield* trace("unequip", turtle.unequip("right"), String);

  yield* trace("equip pickaxe", turtle.equip("left", { item: "minecraft:diamond_pickaxe" }), done);

  yield* trace(
    "equipped",
    turtle.equipped,
    ({ left, right }) => `${some(left, (item) => item.name)} ${some(right, (item) => item.name)}`,
  );

  yield* trace("refuel stick", turtle.refuel({ item: "minecraft:stick" }), (fuel) =>
    fuel === Infinity ? "unlimited" : String(fuel),
  );

  yield* trace("refuel dirt", turtle.refuel({ item: "minecraft:dirt", count: 0 }), String);

  yield* trace("up at the top", turtle.up(), done);
});

const lockSim = TurtleSim.make({ fuel: "unlimited" });

const lockChecks = Effect.gen(function* () {
  const turtle = yield* Turtle;

  yield* Effect.all(
    [turtle.forward(3), turtle.turnRight, turtle.exclusive(Effect.andThen(turtle.back(), turtle.turnLeft))],
    {
      concurrency: "unbounded",
    },
  );

  yield* trace("calls", lockSim.calls, (calls) => calls.join(","));
});

const program = Effect.gen(function* () {
  print("turtle ready");

  yield* trace("real turtle", Effect.provide(Effect.service(Turtle), Turtle.layer), done);

  yield* Effect.provide(mining, mine.layer);

  yield* Effect.provide(inventoryChecks, inventory.layer);

  yield* Effect.provide(lockChecks, lockSim.layer);

  print("turtle done");
});

CcRuntime.runMain(program);
