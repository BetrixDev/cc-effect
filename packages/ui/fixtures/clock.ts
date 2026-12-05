import { CcRuntime } from "@cc-effect/cc";
import { Ui, UiRuntime } from "../src/index.ts";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

const Msg = UiSchema.TaggedEnum({ Tick: {} });

const Clock = Ui.component({
  name: "Clock",
  model: Schema.Struct({ ticks: Schema.Finite }),
  message: Msg,
}).make({
  init: () => ({ ticks: 0 }),
  update: { Tick: ($) => $.evolve({ ticks: (ticks) => ticks + 1 }) },
  subscriptions: () => [Subscription.make("tick", Stream.tick("1 second").pipe(Stream.as(Msg.Tick())))],
  view: (h, { ticks }) => h.text(`Ticks: ${ticks}`),
});

CcRuntime.runMain(UiRuntime.run(Clock, {}));
