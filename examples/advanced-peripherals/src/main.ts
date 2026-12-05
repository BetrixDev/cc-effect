import { ChatBox, MeBridge, PlayerDetector } from "@cc-effect/advanced-peripherals";
import type { CraftingFailed, TextComponent } from "@cc-effect/advanced-peripherals";
import { CcRuntime, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

class Chat extends Peripheral.Service<Chat>()("Chat", ChatBox) {}

class Storage extends Peripheral.Service<Storage>()("Storage", MeBridge) {}

class Players extends Peripheral.Service<Players>()("Players", PlayerDetector) {}

const prefix: TextComponent = { text: "Storage", color: "aqua" };

const itemId = (item: string) => (item.includes(":") ? item : `minecraft:${item}`);

const reply = (player: string, message: Exclude<TextComponent, string>) =>
  Effect.gen(function* () {
    const chat = yield* Chat;

    yield* chat.tell(player, message, { prefix });
  });

const stock = (player: string, item: string) =>
  Effect.gen(function* () {
    const storage = yield* Storage;
    const stack = yield* storage.items.get(itemId(item));

    yield* reply(
      player,
      Option.match(stack, {
        onNone: () => [{ text: `No ${item} in storage`, color: "red" }],
        onSome: ({ displayName, count }) => [
          { text: `${displayName}: `, color: "gray" },
          { text: `${count}`, color: "green", bold: true },
        ],
      }),
    );
  });

const craftFailed = (player: string, error: CraftingFailed) =>
  reply(player, [
    { text: `Craft failed: ${error.reason}`, color: "red" },
    ...error.missing.map((stack) => ({ text: ` ${stack.count}x ${stack.displayName}`, color: "gray" as const })),
  ]);

const craft = (player: string, item: string, count: number) =>
  Effect.gen(function* () {
    const storage = yield* Storage;
    const job = yield* storage.items.craft({ name: itemId(item), count });

    yield* reply(player, { text: `Crafting ${count}x ${item} (job ${job.id})`, color: "yellow" });

    yield* job.await();

    yield* reply(player, { text: `Crafted ${count}x ${item}`, color: "green" });
  }).pipe(Effect.catchTag("CraftingFailed", (error) => craftFailed(player, error)));

const command = (player: string, message: string) => {
  const [name, item, amount] = message
    .trim()
    .split(" ")
    .filter((word) => word !== "");

  if (name === "!stock" && item !== undefined) {
    return stock(player, item);
  }

  if (name === "!craft" && item !== undefined) {
    return craft(player, item, Math.max(1, Number(amount ?? "1") || 1));
  }

  return Effect.void;
};

const bot = Effect.gen(function* () {
  const chat = yield* Chat;

  yield* Effect.log(`listening on ${chat.name}`);

  yield* chat.messages.pipe(
    Stream.filter(({ message }) => message.startsWith("!")),
    Stream.runForEach(({ username, message }) =>
      command(username, message).pipe(
        Effect.catch((error) => Effect.logWarning(`${username}: ${message} failed: ${error._tag}`)),
      ),
    ),
  );
});

const greeter = Effect.gen(function* () {
  const players = yield* Players;

  yield* players.joins.pipe(
    Stream.runForEach(({ username }) =>
      reply(username, { text: `Welcome back, ${username}! Try !stock iron_ingot`, color: "gold" }).pipe(
        Effect.catch((error) => Effect.logWarning(`greeting ${username} failed: ${error._tag}`)),
      ),
    ),
  );
});

const program = Effect.all([bot, greeter], { concurrency: "unbounded", discard: true });

CcRuntime.runMain(program, { layer: Layer.mergeAll(Chat.layer(), Storage.layer(), Players.layer()) });
