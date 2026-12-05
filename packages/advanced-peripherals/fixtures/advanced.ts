import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import {
  ChatBox,
  EnvironmentDetector,
  GeoScanner,
  MeBridge,
  PlayerDetector,
  RsBridge,
} from "../src/index.ts";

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
  error._tag === "PeripheralCallError" && error.message !== undefined
    ? `${error._tag} ${error.message}`
    : error.reason === undefined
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

const chatChecks = Effect.gen(function* () {
  const chat = yield* Peripheral.find(ChatBox);

  yield* trace(
    "say",
    chat.say("hello é", { prefix: "Bot", brackets: "<>", bracketColor: "&6" }),
    () => "sent",
  );

  yield* trace("say again at once", chat.say("too soon"), () => "sent");

  yield* Effect.sleep("1100 millis");

  yield* trace(
    "say component",
    chat.say([
      { text: "Stock: ", color: "gold" },
      { text: "128 ✓", bold: true },
    ]),
    () => "sent",
  );

  yield* Effect.sleep("1100 millis");

  yield* trace("tell nobody", chat.tell("Herobrine", "boo"), () => "sent");

  yield* trace("tell Steve", chat.tell("Steve", "hi", { range: 32 }), () => "sent");

  yield* Effect.sleep("1100 millis");

  yield* trace(
    "toast",
    chat.toast("Steve", { title: "Craft", message: { text: "done", color: "green" } }),
    () => "sent",
  );
});

const playerChecks = Effect.gen(function* () {
  const detector = yield* Peripheral.find(PlayerDetector);

  yield* trace("online", detector.online, (names) => names.join(","));

  yield* trace("inRange(5)", detector.inRange(5), (names) => names.join(","));

  yield* trace("player(Steve)", detector.player("Steve", { decimals: 1 }), (info) =>
    some(
      info,
      ({ x, z, details }) => `${x},${z} ${some(details, (d) => `${d.name} ${d.health}/${d.maxHealth}`)}`,
    ),
  );

  yield* trace("player(Alex)", detector.player("Alex"), (info) =>
    some(info, ({ x, details }) => `${x} details=${Option.isSome(details)}`),
  );

  yield* trace("player(Ghost)", detector.player("Ghost"), (info) => some(info, () => "found"));

  yield* trace("isInRange(5, Ghost)", detector.isInRange(5, "Ghost"), String);

  yield* trace("isInRange(5)", detector.isInRange(5), String);
});

const environmentChecks = Effect.gen(function* () {
  const environment = yield* Peripheral.find(EnvironmentDetector);

  yield* trace("biome", environment.biome, String);

  yield* trace("light", environment.light, ({ block, sky, day }) => `${block}/${sky}/${day}`);

  yield* trace("weather", environment.weather, ({ raining, sunny }) => `raining=${raining} sunny=${sunny}`);

  yield* trace("moonPhase", environment.moonPhase, (phase) => some(phase, String));

  yield* trace("canSleep(Ghost)", environment.canSleep("Ghost"), (check) =>
    "reason" in check ? `no: ${check.reason}` : String(check.canSleep),
  );

  yield* trace("scanEntities(4)", environment.scanEntities(4), (entities) =>
    entities.map((e) => `${e.name}@${e.x},${e.z} ${some(e.health, String)}hp`).join(","),
  );

  yield* trace("scanEntities again", environment.scanEntities(4), (entities) => String(entities.length));

  yield* trace(
    "scanEntities(20)",
    Effect.flatMap(Effect.sleep("2100 millis"), () => environment.scanEntities(20)),
    () => "?",
  );

  yield* trace("radiation", environment.radiation, String);
});

const geoChecks = Effect.gen(function* () {
  const scanner = yield* Peripheral.find(GeoScanner);

  yield* trace("scan(8)", scanner.scan(8), (blocks) =>
    blocks.map((b) => `${b.name}@${b.x},${b.y},${b.z}[${b.tags.length}]`).join(","),
  );

  yield* trace("scan(32)", scanner.scan(32), () => "?");

  yield* trace("analyzeChunk", scanner.analyzeChunk, (ores) => `iron=${ores["minecraft:iron_ore"]}`);
});

const meChecks = Effect.gen(function* () {
  const me = yield* Peripheral.find(MeBridge);

  yield* trace("find(RsBridge)", Peripheral.find(RsBridge), () => "?");

  yield* trace("me.items.list()", me.items.list(), (stacks) =>
    stacks
      .map((s) => `${s.name}x${s.count}${Option.getOrElse(s.isCraftable, () => false) ? "*" : ""}`)
      .join(","),
  );

  yield* trace("me.items.list(#c:ingots)", me.items.list({ tag: "c:ingots" }), (stacks) =>
    stacks.map((s) => s.displayName).join(","),
  );

  yield* trace("me.items.get(cobblestone)", me.items.get("minecraft:cobblestone"), (stack) =>
    some(stack, (s) => `${s.count} max=${s.maxStackSize}`),
  );

  yield* trace("me.items.get(dirt)", me.items.get("minecraft:dirt"), (stack) => some(stack, () => "found"));

  yield* trace("me.fluids.list()", me.fluids.list(), (stacks) =>
    stacks.map((s) => `${s.type}:${s.name}x${s.count} ${some(s.fluidType, () => "typed")}`).join(","),
  );

  yield* trace("me.chemicals.list()", me.chemicals.list(), () => "?");

  yield* trace(
    "me.items.export(up)",
    me.items.export({ name: "minecraft:cobblestone", count: 16 }, "up"),
    String,
  );

  yield* trace("me.items.export(nowhere)", me.items.export("minecraft:cobblestone", "nowhere"), String);

  yield* trace("me.energy", me.energy, ({ stored, capacity, usage }) => `${stored}/${capacity} @${usage}`);

  yield* trace(
    "me.items.storage",
    me.items.storage,
    ({ total, used, available }) => `${used}/${total} (${available})`,
  );

  yield* trace("me.craftingCpus", me.craftingCpus, (cpus) =>
    cpus.map((c) => `${c.name}:${c.storage}`).join(","),
  );

  yield* trace("me.items.isCraftable(iron)", me.items.isCraftable("minecraft:iron_ingot"), String);

  yield* trace("me.patterns", me.patterns, (patterns) =>
    patterns
      .map(
        (p) =>
          `${p.patternType}:${some(p.primaryOutput, (o) => o.name)}<-${p.inputs.map((i) => `${i.options[0]?.name}x${some(i.multiplier, String)}`).join("+")}`,
      )
      .join(","),
  );

  yield* trace(
    "me.pattern(output iron)",
    me.pattern({ output: { item: "minecraft:iron_ingot" } }),
    (pattern) => some(pattern, (p) => p.patternType),
  );

  yield* trace("me.pattern(output dirt)", me.pattern({ output: "minecraft:dirt" }), (pattern) =>
    some(pattern, (p) => p.patternType),
  );

  const crafted = Effect.gen(function* () {
    const job = yield* me.items.craft({ name: "minecraft:iron_ingot", count: 32 });

    const events = yield* job.bridge === me.name
      ? Effect.forkChild(Stream.runCollect(Stream.take(me.craftingEvents, 3)))
      : Effect.die("wrong bridge");

    const done = yield* job.await({ poll: "5 seconds" });

    const seen = yield* Fiber.join(events);

    return `job ${job.id} done=${done.done} ${done.progress}/${done.totalItems}; events ${seen.map((e) => e.message).join(",")}`;
  });

  yield* trace("craft iron", crafted, String);

  const missing = Effect.flatMap(me.items.craft({ name: "minecraft:diamond", count: 3 }), (job) =>
    job.await(),
  );

  yield* trace(
    "craft diamond",
    Effect.catchTag(missing, "CraftingFailed", (failed) =>
      Effect.succeed(
        `failed ${failed.reason}: ${failed.missing.map((s) => `${s.name}x${s.count}`).join(",")}`,
      ),
    ),
    String,
  );

  yield* trace("craft dirt", me.items.craft("minecraft:dirt"), () => "?");

  yield* trace("me.craftingJob(1)", me.craftingJob(1), (job) => some(job, (j) => `#${j.id}`));

  yield* trace("me.craftingJob(99)", me.craftingJob(99), (job) => some(job, (j) => `#${j.id}`));
});

const program = Effect.gen(function* () {
  print("ap ready");

  const clicks = yield* Effect.forkChild(
    Effect.flatMap(Peripheral.find(PlayerDetector), (detector) => Stream.runHead(detector.clicks)),
  );

  const messages = yield* Effect.forkChild(
    Effect.flatMap(Peripheral.find(ChatBox), (chat) => Stream.runHead(chat.messages)),
  );

  yield* chatChecks;

  yield* playerChecks;

  yield* environmentChecks;

  yield* geoChecks;

  yield* meChecks;

  yield* trace("click", Fiber.join(clicks), (click) => some(click, (c) => c.username));

  yield* trace("chat", Fiber.join(messages), (message) =>
    some(message, (m) => `${m.username}: ${m.message} hidden=${m.hidden}`),
  );

  print("ap done");
});

CcRuntime.runMain(program);
