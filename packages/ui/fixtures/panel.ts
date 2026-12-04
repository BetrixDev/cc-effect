import { CcRuntime } from "@cc-effect/cc";
import { Ui, UiRuntime } from "../src/index.ts";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

const Msg = UiSchema.TaggedEnum({ Raise: {}, Lower: {} });

const Panel = Ui.component({
  name: "Panel",
  model: Schema.Struct({ level: Schema.Finite }),
  message: Msg,
}).make({
  init: () => ({ level: 5 }),
  update: {
    Raise: ($) => $.evolve({ level: (level) => Math.min(10, level + 1) }),
    Lower: ($) => $.evolve({ level: (level) => Math.max(0, level - 1) }),
  },
  view: (h, { level }) =>
    h.box
      .style({ padding: 1, gap: 1 })
      .children(
        h.text.style({ fg: "yellow", textAlign: "center" }).children("REACTOR"),
        h.meter.value(level / 10),
        h.text(`Level ${level}/10`),
        h.box
          .style({ direction: "row", gap: 1 })
          .children(h.button("-").on("press", Msg.Lower()), h.button("+").on("press", Msg.Raise())),
      ),
});

CcRuntime.runMain(UiRuntime.run(Panel, {}, { monitor: true }));
