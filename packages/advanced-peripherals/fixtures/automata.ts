import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { Automata, Chunky, Compass, EndAutomata, HusbandryAutomata, WeakAutomata } from "../src/index.ts";

const record = (line: string) =>
  Effect.sync(() => {
    const [file] = fs.open("trace.txt", "a");

    file?.writeLine(line);

    file?.close();
  });

interface Failure {
  readonly _tag: string;
  readonly reason?: string;
  readonly operation?: string;
  readonly message?: string;
}

const describe = (error: Failure) =>
  error.reason === undefined
    ? error.operation === undefined
      ? error._tag
      : `${error._tag} ${error.operation}`
    : `${error._tag} ${error.reason}`;

const trace = <A, E extends Failure>(
  label: string,
  effect: Effect.Effect<A, E>,
  show: (value: A) => string,
) =>
  effect.pipe(
    Effect.map((value) => `ok ${show(value)}`),
    Effect.catch((error) => Effect.succeed(`error ${describe(error)}`)),
    Effect.flatMap((line) => record(`${label}: ${line}`)),
  );

const some = <A>(option: Option.Option<A>, show: (value: A) => string) =>
  Option.match(option, { onNone: () => "none", onSome: show });

const done = () => "done";

const upgradeChecks = Effect.gen(function* () {
  const compass = yield* Peripheral.find(Compass);

  yield* trace("facing", compass.facing, String);

  yield* trace("chunky", Peripheral.find(Chunky), (chunky) => chunky.name);

  const cores = yield* Peripheral.findAll(Automata);

  yield* trace("cores", Effect.succeed(cores), (found) => found.map((core) => core.name).join(","));
});

const weakChecks = Effect.gen(function* () {
  const weak = yield* Peripheral.find(WeakAutomata);

  yield* trace("lookAtBlock", weak.lookAtBlock(), (block) =>
    some(block, (b) => `${b.name} ${b.tags.join(",")}`),
  );

  yield* trace("lookAtBlock up", weak.lookAtBlock({ pitch: -90 }), (block) => some(block, (b) => b.name));

  yield* trace("lookAtEntity", weak.lookAtEntity(), (entity) => some(entity, (e) => e.name));

  yield* trace("dig", weak.dig({ sneak: true }), done);

  yield* trace("dig again", weak.dig(), done);

  yield* trace("dig cooldown", weak.cooldowns.dig, (ms) => String(ms > 0));

  yield* trace("useOnBlock", weak.useOnBlock(), (used) => `${used.consumed} ${used.result}`);

  yield* trace("place", weak.place({ y: 1, front: "north", text: "hi" }), done);

  yield* trace("scanItems", weak.scanItems, (items) =>
    items.map((item) => `${item.name}x${item.count}#${item.entityId}`).join(","),
  );

  yield* trace("collect", weak.collect(), done);

  yield* trace("collectItem", weak.collectItem("minecraft:apple", 2), done);

  yield* trace("charge", weak.charge(), (fuel) => some(fuel, String));

  yield* trace("fuel", weak.fuel.level, String);

  yield* trace("rate 3", weak.fuel.setConsumptionRate(3), done);

  yield* trace(
    "configuration",
    weak.configuration,
    (config) =>
      `${config.interactionRadius} ${config.maxFuelConsumptionRate} ${[...config.operations.entries()]
        .map(([name, op]) => `${name}:${op.baseCooldown}/${op.baseCost}`)
        .join(",")}`,
  );

  yield* trace("feedSoul", weak.feedSoul, (used) => `${used.consumed}`);
});

const endChecks = Effect.gen(function* () {
  const end = yield* Peripheral.find(EndAutomata);

  yield* trace("savePoint", end.savePoint("home"), done);

  yield* trace("points", end.points, (points) => points.join(","));

  yield* trace("distanceTo home", end.distanceTo("home"), (distance) => some(distance, String));

  yield* trace("warpCost nowhere", end.warpCost("nowhere"), (cost) => some(cost, String));

  yield* trace("warp home", end.warp("home"), done);

  yield* trace("warp nowhere", end.warp("nowhere"), done);

  yield* trace("warp cooldown", end.cooldowns.warp, String);
});

const husbandryChecks = Effect.gen(function* () {
  const farm = yield* Peripheral.find(HusbandryAutomata);

  yield* trace("searchAnimals", farm.searchAnimals, (animals) =>
    animals.map((a) => `${a.name}@${a.x},${a.z} baby=${some(a.isBaby, String)}`).join(","),
  );

  yield* trace("inspectAnimal", farm.inspectAnimal(), (animal) =>
    some(animal, (a) => `${a.name} ${some(a.health, String)} love=${some(a.inLove, String)}`),
  );

  yield* trace("useOnAnimal", farm.useOnAnimal(), (used) => `${used.consumed} ${used.result}`);

  yield* trace("captured before", farm.captured, (animal) => some(animal, (a) => a.name));

  yield* trace("release empty", farm.release, done);

  yield* trace("capture", farm.capture(), done);

  yield* trace("capture again", farm.capture(), done);

  yield* trace("captured", farm.captured, (animal) => some(animal, (a) => a.name));

  yield* trace("release", farm.release, done);
});

const program = Effect.gen(function* () {
  print("automata ready");

  yield* upgradeChecks;

  yield* weakChecks;

  yield* endChecks;

  yield* husbandryChecks;

  print("automata done");
});

CcRuntime.runMain(program);
