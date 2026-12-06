import { CcRuntime, Gps } from "@cc-effect/cc";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import { OutOfFuel, Pose, Turtle, TurtleSim } from "../src/index.ts";
import type { Location } from "../src/index.ts";

const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

const trace = <A, E extends { readonly _tag: string }, R>(
  label: string,
  effect: Effect.Effect<A, E, R>,
  show: (value: A) => string,
) =>
  effect.pipe(
    Effect.map((value) => `ok ${show(value)}`),
    Effect.catch((error) => Effect.succeed(`error ${error._tag}`)),
    Effect.flatMap((line) => record(`${label}: ${line}`)),
  );

const done = () => "done";

const where = ({ position: { x, y, z }, facing }: Location) => `${x},${y},${z} ${facing}`;

const truth = (sim: TurtleSim.Sim) =>
  Effect.map(sim.snapshot, (snapshot) => where({ position: snapshot.position, facing: snapshot.facing }));

const crafty = TurtleSim.make({
  equipped: { left: "minecraft:crafting_table" },
  inventory: [{ slot: 1, name: "minecraft:oak_planks", count: 4 }],
  recipes: [{ ingredients: { "minecraft:oak_planks": 2 }, result: { name: "minecraft:stick", count: 4 } }],
});

const craftChecks = Effect.gen(function* () {
  const turtle = yield* Turtle;

  yield* trace("craft check", turtle.craft({ limit: 0 }), done);

  yield* trace("craft", Effect.andThen(turtle.craft(), turtle.list), (stacks) =>
    stacks.map((stack) => `${stack.name}x${stack.count}`).join(","),
  );

  yield* trace("craft sticks", turtle.craft(), done);

  yield* trace("craft without table", Effect.andThen(turtle.unequip("left"), turtle.craft()), done);
});

const walker = TurtleSim.make({
  fuel: "unlimited",
  blocks: [
    { x: 1, y: 0, z: -1, name: "minecraft:stone" },
    { x: 0, y: 0, z: -4, name: "minecraft:stone" },
    { x: 0, y: 0, z: -6, name: "minecraft:bedrock", unbreakable: true },
  ],
  entities: [{ x: 2, y: 1, z: -2, name: "minecraft:zombie" }],
  equipped: { right: "minecraft:diamond_pickaxe" },
});

const walking = Effect.gen(function* () {
  const turtle = yield* Turtle;
  const pose = yield* Pose;

  const seen = yield* Effect.forkChild(Stream.runCollect(Stream.take(pose.changes, 3)));

  yield* Effect.yieldNow;

  yield* trace("start", pose.location, where);

  yield* trace(
    "by hand",
    Effect.andThen(Effect.andThen(turtle.forward(), turtle.turnLeft), pose.location),
    where,
  );

  yield* trace("changes", Fiber.join(seen), (locations) => locations.map(where).join(" | "));

  yield* trace("around the stone", Effect.andThen(pose.goTo({ x: 2, y: 0, z: -2 }), pose.location), where);

  yield* trace("up past the zombie", Effect.andThen(pose.goTo({ x: 2, y: 2, z: -2 }), pose.location), where);

  yield* trace("into the stone", pose.goTo({ x: 0, y: 0, z: -5 }, { order: ["y", "x", "z"] }), done);

  yield* trace("blocked at", pose.location, where);

  yield* trace(
    "dig through",
    Effect.andThen(pose.goTo({ x: 0, y: 0, z: -5 }, { dig: true }), pose.location),
    where,
  );

  yield* trace("bedrock", pose.goTo({ x: 0, y: 0, z: -7 }, { dig: true }), done);

  yield* trace("face", Effect.andThen(pose.face("west"), pose.location), where);

  yield* trace("truth", truth(walker), String);
});

const lost = TurtleSim.make({
  fuel: "unlimited",
  position: { x: 100, y: 64, z: -20 },
  facing: "east",
  blocks: [{ x: 101, y: 64, z: -20, name: "minecraft:stone" }],
});

const noGps = TurtleSim.make({ fuel: "unlimited", gps: false });

const saving = TurtleSim.make({ fuel: 100, position: { x: 10, y: 5, z: 10 }, facing: "south" });

const FILE = "pose.dat";

const options = { file: FILE, start: { position: { x: 10, y: 5, z: 10 }, facing: "south" as const } };

const location = Effect.flatMap(Effect.service(Pose), (pose) => pose.location);

const writeFile = (pending: string, fuel: number) =>
  Effect.sync(() => {
    const [handle] = fs.open(FILE, "w");

    handle?.write(textutils.serialise({ x: 10, y: 5, z: 13, facing: "south", pending, fuel }));

    handle?.close();
  });

const savingChecks = Effect.gen(function* () {
  yield* trace(
    "first run",
    Effect.provide(
      Effect.andThen(
        Effect.flatMap(Effect.service(Turtle), (turtle) => turtle.forward(3)),
        location,
      ),
      Pose.layerNative(saving.native, options),
    ),
    where,
  );

  yield* trace("next run", Effect.provide(location, Pose.layerNative(saving.native, options)), where);

  const fuel = (yield* saving.snapshot).fuel;
  const level = typeof fuel === "number" ? fuel : 0;

  yield* writeFile("forward", level + 1);

  yield* trace(
    "cut off after moving",
    Effect.provide(location, Pose.layerNative(saving.native, options)),
    where,
  );

  yield* writeFile("forward", level);

  yield* trace(
    "cut off before moving",
    Effect.provide(location, Pose.layerNative(saving.native, options)),
    where,
  );
});

const thirsty = TurtleSim.make({
  fuel: 2,
  inventory: [
    { slot: 1, name: "minecraft:chest", count: 1 },
    { slot: 2, name: "minecraft:coal", count: 3 },
  ],
  items: { "minecraft:chest": { fuel: 300 } },
});

const fuelChecks = Effect.gen(function* () {
  const turtle = yield* Turtle;
  const pose = yield* Pose;

  yield* trace("too far", pose.goTo({ x: 0, y: 0, z: -5 }), done);

  yield* trace("did not move", pose.location, where);

  yield* trace(
    "refuel from coal",
    Effect.andThen(pose.goTo({ x: 0, y: 0, z: -5 }, { refuel: "minecraft:coal" }), turtle.list),
    (stacks) => stacks.map((stack) => `${stack.name}x${stack.count}`).join(","),
  );

  yield* trace("arrived", pose.location, where);

  yield* trace(
    "no coal left to burn",
    pose.goTo({ x: 0, y: 0, z: -500 }, { refuel: "minecraft:charcoal" }),
    done,
  );
});

const program = Effect.gen(function* () {
  print("pose ready");

  yield* trace("gps without a modem", Gps.locate(), done);

  yield* Effect.provide(craftChecks, crafty.layer);

  yield* Effect.provide(walking, Pose.layerNative(walker.native));

  yield* trace(
    "calibrate",
    Effect.provide(location, Pose.layerNative(lost.native, { gps: true, locate: lost.locate })),
    where,
  );

  yield* trace("calibrated truth", truth(lost), String);

  yield* trace(
    "calibrate without gps",
    Effect.provide(location, Pose.layerNative(noGps.native, { gps: true, locate: noGps.locate })),
    where,
  );

  yield* savingChecks;

  yield* Effect.provide(fuelChecks, Pose.layerNative(thirsty.native));

  yield* Effect.logError(Cause.fail(new OutOfFuel({ direction: "up", moved: 2 })));

  yield* Effect.logError(Cause.die(new Error("boom")));

  print("pose done");
});

CcRuntime.runMain(program);
