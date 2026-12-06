import { CcRuntime } from "@cc-effect/cc";
import { Pose, Turtle } from "@cc-effect/turtle";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

const setting: unknown = settings.get("miner.length");
const LENGTH = typeof setting === "number" ? setting : 16;

const HOME = { x: 0, y: 0, z: 0 };

const FUEL = new Set(["minecraft:coal", "minecraft:charcoal", "minecraft:coal_block"]);

const isFuel = (name: string) => FUEL.has(name);

const watchInventory = Effect.gen(function* () {
  const turtle = yield* Turtle;

  yield* turtle.changes.pipe(
    Stream.mapEffect(() => turtle.emptySlots),
    Stream.changes,
    Stream.runForEach((empty) => Effect.log(`${empty} empty slots`)),
  );
});

const unload = Effect.gen(function* () {
  const turtle = yield* Turtle;

  for (const stack of yield* turtle.list) {
    if (!isFuel(stack.name)) {
      const dropped = yield* turtle.drop("front", { slot: stack.slot });

      yield* Effect.log(`stored ${dropped} ${stack.name}`);
    }
  }
});

const mine = Effect.gen(function* () {
  const turtle = yield* Turtle;
  const pose = yield* Pose;

  for (let depth = 1; depth <= LENGTH; depth++) {
    const reached = yield* pose.goTo({ x: 0, y: 0, z: -depth }, { dig: true }).pipe(
      Effect.as(true),
      Effect.catchTag("Blocked", () => Effect.as(Effect.log("hit something unbreakable"), false)),
    );

    if (!reached) {
      return;
    }

    yield* turtle.dig("up");
  }
});

const program = Effect.gen(function* () {
  const turtle = yield* Turtle;
  const pose = yield* Pose;

  yield* Effect.forkChild(watchInventory);

  const fuel = yield* turtle.refuel({ until: LENGTH * 2 + 10, item: (stack) => isFuel(stack.name) });

  yield* Effect.log(`fuel ${fuel}, mining ${LENGTH} blocks`);

  yield* mine;

  yield* Effect.log("heading home");

  yield* pose.goTo(HOME, { dig: true });

  yield* pose.face("south");

  yield* unload;

  yield* pose.face("north");

  yield* Effect.log(`done: ${yield* turtle.count()} items kept`);
}).pipe(
  Effect.catchTags({
    NotEnoughFuel: (error) => Effect.logError(`need ${error.wanted} fuel, have ${error.level}: add coal`),
    NoTool: () => Effect.logError("equip a pickaxe first"),
  }),
);

CcRuntime.runMain(program, {
  layer: Pose.layer({
    file: "/.miner-pose",
    start: { position: HOME, facing: "north" },
  }),
});
