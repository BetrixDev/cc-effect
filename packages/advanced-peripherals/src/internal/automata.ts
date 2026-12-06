import { Lua } from "@cc-effect/cc";
import type { Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { cooldown, fuel } from "./abilities.ts";
import { attempt, confirm, decodeOr, failure, positional } from "./call.ts";
import type { ApFailure } from "./call.ts";
import { itemStack } from "./decode.ts";
import { creature } from "./entity.ts";
import { opt, tagsOf } from "./fields.ts";
import type { Automata } from "../turtle/Automata.ts";
import type {
  AutomataConfiguration,
  GroundItem,
  Interaction,
  LookedBlock,
  OperationSettings,
} from "../turtle/results.ts";

/**
 * Calls a method that returns `consumed, result` (Minecraft's `InteractionResult`) on success, and
 * `nil, reason` on failure.
 */
export const interact = (
  device: Peripheral.Device,
  method: string,
  ...args: ReadonlyArray<unknown>
): Effect.Effect<Interaction, ApFailure> =>
  Effect.flatMap(
    device.call(method, ...args),
    ([consumed, result]): Effect.Effect<Interaction, ApFailure> => {
      if (typeof consumed === "boolean" && typeof result === "string") {
        return Effect.succeed({ consumed, result });
      }

      return typeof result === "string"
        ? Effect.fail(failure(device.name, method, result))
        : decodeOr(device.name, method, () => Option.none(), consumed);
    },
  );

/** `effect`, with AP's `reason` for "nothing there" as `None`. */
export const noneOn =
  (reason: string) =>
  <A>(effect: Effect.Effect<A, ApFailure>): Effect.Effect<Option.Option<A>, ApFailure> =>
    Effect.catchIf(
      Effect.asSome(effect),
      (error: ApFailure) => error._tag === "ApError" && error.reason === reason,
      () => Effect.succeedNone,
    );

const lookedBlock: Lua.Decoder<LookedBlock> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.map(opt(raw, "name", Lua.string), (name) => ({ name, tags: tagsOf(raw), raw })),
  );

const groundItem: Lua.Decoder<GroundItem> = (value) =>
  Option.flatMap(itemStack(value), (stack) =>
    Option.map(opt(stack.raw, "entityID", Lua.number), (entityId) => ({ ...stack, entityId })),
  );

const settings: Lua.Decoder<OperationSettings> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.all({
      baseCooldown: opt(raw, "baseCooldown", Lua.number),
      baseCost: opt(raw, "baseCost", Lua.number),
    }),
  );

const configuration: Lua.Decoder<AutomataConfiguration> = (value) =>
  Option.flatMap(Lua.record(value), (raw) =>
    Option.map(
      Option.all({
        interactionRadius: opt(raw, "interactionRadius", Lua.number),
        maxFuelConsumptionRate: opt(raw, "maxFuelConsumptionRate", Lua.number),
      }),
      (fields) => ({
        ...fields,
        operations: new Map(
          Object.entries(Option.getOrElse(Lua.dict(Lua.unknown)(raw), () => ({}))).flatMap(([key, entry]) =>
            Option.match(settings(entry), { onNone: () => [], onSome: (found) => [[key, found] as const] }),
          ),
        ),
        raw,
      }),
    ),
  );

/** What every automata core can do: the Weak core's plugins, but `feedSoul`. */
export const core = (device: Peripheral.Device): Automata => ({
  name: device.name,
  lookAtBlock: (aim) =>
    noneOn("No block find")(attempt(device, lookedBlock, "lookAtBlock", ...positional(aim))),
  lookAtEntity: (aim) =>
    noneOn("No entity find")(attempt(device, creature, "lookAtEntity", ...positional(aim))),
  dig: (options) => confirm(device, "digBlock", ...positional(options)),
  useOnBlock: (options) => interact(device, "useOnBlock", ...positional(options)),
  place: (options) => confirm(device, "placeBlock", options ?? {}),
  scanItems: device.get(Lua.array(groundItem), "scanItems"),
  collect: (count) => confirm(device, "collectItems", ...positional(count)),
  collectItem: (name, count) => confirm(device, "collectSpecificItem", ...positional(name, count)),
  charge: (amount) =>
    Effect.flatMap(
      device.call("chargeTurtle", ...positional(amount)),
      ([charged, received]): Effect.Effect<Option.Option<number>, ApFailure> => {
        if (typeof received === "string") {
          return Effect.fail(failure(device.name, "chargeTurtle", received));
        }

        return charged === true
          ? Effect.asSome(decodeOr(device.name, "chargeTurtle", Lua.number, received))
          : Effect.succeedNone;
      },
    ),
  configuration: device.get(configuration, "getConfiguration"),
  fuel: fuel(device),
  cooldowns: {
    dig: cooldown(device, "dig"),
    useOnBlock: cooldown(device, "useOnBlock"),
    suck: cooldown(device, "suck"),
    place: cooldown(device, "accurePlace"),
  },
});
