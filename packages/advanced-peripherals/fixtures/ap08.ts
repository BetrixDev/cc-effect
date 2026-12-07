import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { MeBridge, PlayerDetector } from "../src/index.ts";
import { some, trace } from "./trace.ts";

const playerChecks = Effect.gen(function* () {
  const detector = yield* Peripheral.find(PlayerDetector);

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
});

const bridgeChecks = Effect.gen(function* () {
  const me = yield* Peripheral.find(MeBridge);

  yield* trace("items.get(iron)", me.items.get("minecraft:iron_ingot"), (stack) =>
    some(
      stack,
      (s) =>
        `${s.count} tags=${[...s.tags].toSorted().join(",")} fingerprint=${Option.isSome(s.fingerprint)}`,
    ),
  );

  yield* trace("items.get(bedrock)", me.items.get("minecraft:bedrock"), (stack) =>
    some(stack, () => "found"),
  );

  yield* trace("items.storage", me.items.storage, ({ total }) => String(total));

  yield* trace(
    "items.export(right)",
    me.items.export({ name: "minecraft:dirt", count: 16 }, "right"),
    String,
  );

  yield* trace("items.export(nowhere)", me.items.export("minecraft:dirt", "nowhere"), String);

  yield* trace("craft torch", me.items.craft({ name: "minecraft:torch", count: 5 }), (job) => `#${job.id}`);

  yield* Effect.sleep("300 millis");

  yield* trace("craftingTasks", me.craftingTasks, (tasks) =>
    tasks.map((task) => some(task.jobId, String)).join(","),
  );
});

const program = Effect.gen(function* () {
  const detector = yield* Peripheral.find(PlayerDetector);

  const clicks = yield* Effect.forkChild(Stream.runHead(detector.clicks));

  const joins = yield* Effect.forkChild(Stream.runHead(detector.joins));

  print("ap08 ready");

  yield* playerChecks;

  yield* bridgeChecks;

  yield* trace("click", Fiber.join(clicks), (click) => some(click, (c) => c.username));

  yield* trace("join", Fiber.join(joins), (join) =>
    some(join, (j) => `${j.username} ${some(j.uuid, (uuid) => uuid)} ${j.dimension}`),
  );

  print("ap08 done");
});

CcRuntime.runMain(program);
