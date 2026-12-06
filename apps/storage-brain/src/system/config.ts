import { Inventory, Peripheral } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { ConfigKey } from "../commands/syntax.ts";
import type { Reply } from "./admins.ts";
import { dumpTarget } from "./automation.ts";
import { logTo } from "./state.ts";
import type { State } from "./state.ts";
import { save } from "./store.ts";
import type { Config } from "./store.ts";
import { withField } from "../domain/fields.ts";

const line = (text: string, tone: Reply["tone"] = "white"): Reply => ({ text, tone });

const change = (config: Config, key: ConfigKey, value: string): Effect.Effect<Config | string> => {
  switch (key) {
    case "dump":
      if (value === "auto") {
        return Effect.succeed(withField(config, "dump", undefined));
      }

      return Effect.map(Effect.option(Peripheral.wrap(Inventory, value)), (found) =>
        found._tag === "Some"
          ? { ...config, dump: value }
          : `'${value}' isn't an inventory attached to this computer.`,
      );
    case "interval": {
      const seconds = Number.parseFloat(value);

      return Effect.succeed(
        Number.isNaN(seconds) || seconds < 1 || seconds > 120
          ? "The interval is a number of seconds from 1 to 120."
          : { ...config, interval: seconds },
      );
    }
    case "range": {
      if (value === "off") {
        return Effect.succeed(withField(config, "range", undefined));
      }

      const blocks = Number.parseInt(value, 10);

      return Effect.succeed(
        Number.isNaN(blocks) || blocks < 1
          ? "The range is a number of blocks, or off."
          : { ...config, range: blocks },
      );
    }
  }
};

/** `!config` (show the settings) and `!config <key> <value>`. */
export const configCommand = (
  ref: SubscriptionRef.SubscriptionRef<State>,
  command:
    | { readonly _tag: "ConfigShow" }
    | { readonly _tag: "ConfigSet"; readonly key: ConfigKey; readonly value: string },
): Effect.Effect<ReadonlyArray<Reply>> =>
  Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(ref);

    if (command._tag === "ConfigShow") {
      const target = yield* dumpTarget(state);

      return [
        line(`dump: ${state.config.dump ?? `auto (${target ?? "none found"})`}`),
        line(`interval: ${state.config.interval} s`),
        line(`range: ${state.config.range === undefined ? "off" : `${state.config.range} blocks`}`),
        line("Change one with !config <dump|interval|range> <value>.", "gray"),
      ];
    }

    const next = yield* change(state.config, command.key, command.value);

    if (typeof next === "string") {
      return [line(next, "red")];
    }

    yield* SubscriptionRef.update(ref, (current) => ({ ...current, config: next }));

    yield* save.config(next).pipe(Effect.orElseSucceed(() => undefined));

    yield* logTo(ref, `config ${command.key} set to ${command.value}`, "lightBlue");

    return [line(`Saved: ${command.key} = ${command.value}.`, "green")];
  });
