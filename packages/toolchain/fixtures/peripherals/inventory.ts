import { CcRuntime, Inventory, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { Stack } from "@cc-effect/cc";
import { outcome, record } from "./trace.ts";

const stacks = (list: ReadonlyArray<Stack>) => list.map((s) => `${s.slot}=${s.name}x${s.count}`).join(",");

const program = Effect.gen(function* () {
  print("inventory ready");

  const chest = yield* Peripheral.find(Inventory);

  yield* record(`name: ${chest.name}`);

  yield* record(`size: ${yield* outcome(chest.size, (size) => `${size}`)}`);

  yield* record(`list: ${yield* outcome(chest.list, stacks)}`);

  yield* record(
    `item(5): ${yield* outcome(chest.item(5), (item) =>
      Option.match(item, {
        onNone: () => "none",
        onSome: (detail) =>
          `${detail.displayName} max=${detail.maxCount} damage=${Option.getOrElse(detail.damage, () => -1)}`,
      }),
    )}`,
  );

  yield* record(
    `item(6).tags: ${yield* outcome(chest.item(6), (item) =>
      Option.match(item, { onNone: () => "none", onSome: (detail) => detail.tags.join(",") }),
    )}`,
  );

  yield* record(
    `item(2): ${yield* outcome(chest.item(2), (item) => (Option.isNone(item) ? "none" : "some"))}`,
  );

  yield* record(`item(99): ${yield* outcome(chest.item(99), () => "some")}`);

  yield* record(`itemLimit(1): ${yield* outcome(chest.itemLimit(1), (limit) => `${limit}`)}`);

  yield* record(
    `push: ${yield* outcome(chest.push({ to: chest, fromSlot: 1, limit: 10, toSlot: 2 }), (n) => `${n}`)}`,
  );

  yield* record(
    `pull: ${yield* outcome(chest.pull({ from: "left", fromSlot: 2, limit: 4 }), (n) => `${n}`)}`,
  );

  yield* record(
    `push to nowhere: ${yield* outcome(chest.push({ to: "nowhere", fromSlot: 1 }), (n) => `${n}`)}`,
  );

  yield* record(`list after: ${yield* outcome(chest.list, stacks)}`);

  const sizes = yield* Effect.all(
    Array.from({ length: 10 }, () => chest.size),
    { concurrency: "unbounded" },
  );

  yield* record(`concurrent sizes: ${sizes.length}`);
});

CcRuntime.runMain(program);
