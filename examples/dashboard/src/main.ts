import { CcRuntime } from "@cc-effect/cc";
import { Ui, UiRuntime } from "@cc-effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";

const Msg = UiSchema.TaggedEnum({ Tick: {}, Toggle: {}, Reset: {} });

const clamp = (value: number) => Math.min(100, Math.max(0, value));

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const Dashboard = Ui.component({
  name: "Dashboard",
  model: Schema.Struct({ uptime: Schema.Finite, storage: Schema.Finite, generator: Schema.Boolean }),
  message: Msg,
}).make({
  init: () => ({ uptime: 0, storage: 50, generator: true }),
  update: {
    Tick: ($) =>
      $.evolve({
        uptime: (uptime) => uptime + 1,
        storage: (storage) => clamp(storage + ($.model.generator ? 3 : -2)),
      }),
    Toggle: ($) => $.evolve({ generator: (on) => !on }),
    Reset: ($) => $.evolve({ uptime: () => 0, storage: () => 50 }),
  },
  subscriptions: () => [Subscription.make("tick", Stream.tick("1 second").pipe(Stream.as(Msg.Tick())))],
  view: (h, { uptime, storage, generator }) =>
    h.box.children(
      h.box
        .style({ direction: "row", justify: "between", bg: "blue", padding: [0, 1] })
        .children(h.text("BASE STATUS"), h.text(`up ${clock(uptime)}`)),
      h.box.style({ padding: 1, gap: 1 }).children(
        h.box
          .style({ direction: "row", gap: 1 })
          .children(
            h.text.style({ width: 8 }).children("Storage"),
            h.meter.style({ width: "fill", fg: storage < 20 ? "red" : "lime" }).value(storage / 100),
            h.text.style({ width: 4, textAlign: "right" }).children(`${storage}%`),
          ),
        h.box
          .style({ direction: "row", gap: 1 })
          .children(
            h.text.style({ width: 8 }).children("Gen"),
            h.text.style({ fg: generator ? "lime" : "red" }).children(generator ? "running" : "stopped"),
          ),
        h.box.style({ direction: "row", gap: 1 }).children(
          h.button
            .style({ bg: generator ? "red" : "green" })
            .children(generator ? "Stop" : "Start")
            .on("press", Msg.Toggle()),
          h.button("Reset").on("press", Msg.Reset()),
        ),
      ),
    ),
});

const onMonitor = UiRuntime.run(Dashboard, {}, { monitor: true });

CcRuntime.runMain(onMonitor.pipe(Effect.catchTag("PeripheralNotFound", () => UiRuntime.run(Dashboard, {}))));
