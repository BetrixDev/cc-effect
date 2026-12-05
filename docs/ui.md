# `@cc-effect/ui`

`effect` 4.2 ships a UI core, `effect/ui`: components with a Model, messages and `update`, views
built from an element vocabulary, subscriptions, and a renderer that drives a host. `@cc-effect/ui`
is a host for CC: Tweaked. It gives components a vocabulary of CC elements, lays them out on the
character grid, and draws them on the computer's screen or a monitor, with clicks and touches as
events.

```ts
import { CcRuntime } from "@cc-effect/cc";
import { Ui, UiRuntime } from "@cc-effect/ui";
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
```

`examples/dashboard` is a fuller program: a header bar, a meter that changes colour, buttons and a
clock driven by a subscription. It runs with `cc-effect dev`, on a monitor when one is attached and
on the screen otherwise.

## Elements

| Element  | What                                                                             |
| -------- | -------------------------------------------------------------------------------- |
| `box`    | A container: a column by default, a row with `direction: "row"`                  |
| `text`   | Text, word-wrapped to its width; `textAlign` places each line                    |
| `button` | A row container with a grey background and a cell of padding on each side        |
| `meter`  | A bar, `.value(0..1)`; `fg` colours the filled part (lime), `bg` the rest (grey) |

Strings among a container's children are text nodes. Any element takes `.on("press", msg)`: a
click on the screen or a touch on the monitor sends `msg` from the innermost element under the
cell that has a `press` handler.

## Style

`.style({...})` takes these (`Style.ts`):

- `fg`, `bg`: one of CC's 16 colour names (`"white"`, `"lightBlue"`, `"grey"`, …). Text colour is
  inherited; a background fills the element's whole rectangle.
- `width`, `height`: a number of cells, or `"fill"` (an equal share of the space the siblings
  leave). Unset: fit the content.
- `direction`, `gap`, `padding` (one number, or `[vertical, horizontal]`), `align` (`start`,
  `center`, `end`, `stretch`; default `stretch`), `justify` (`start`, `center`, `end`,
  `between`), as in CSS flexbox.
- `textAlign` (`left`, `center`, `right`) on text, or on its container for its text nodes.

## Running

`UiRuntime.run(component, props, options?)` mounts the component and runs until interrupted
(Ctrl+T under `CcRuntime.runMain`):

- `{}` draws on the computer's screen; `mouse_click` is `press`, `term_resize` redraws.
- `{ monitor: true }` draws on the first monitor; `{ monitor: "monitor_3" }` on one by name. Only
  that monitor's `monitor_touch` and `monitor_resize` count. `textScale` sets its text scale.
  Without the monitor, `run` fails with `PeripheralNotFound`.

After every render the host lays the tree out, paints it on a grid of cells and `blit`s only the
rows that changed. A component that fails to start shows its failure instead.

## How it is built

| Module      | What                                                                       |
| ----------- | -------------------------------------------------------------------------- |
| `Ui`        | The vocabulary (`box`, `text`, `button`, `meter`) and `component`          |
| `Layout`    | The host's node tree, word wrap, measuring and placing, hit-testing        |
| `Cells`     | Painting a laid-out tree into `blit` rows, and which rows changed          |
| `UiRuntime` | The `effect/ui` `Renderer.Host`, the screen and monitor targets, and `run` |
| `Style`     | The style types                                                            |

The tests cover layout and painting as unit tests, and run components on the headless CC computer:
a panel on a monitor driven by touches, and a clock driven by a subscription.

## Not yet

- Tried only on the headless computer; not yet in a world.
- No keyboard input, focus, scrolling or text input; `press` is the only event.
- One terminal per `run`; no mirroring onto several monitors.
- Every render lays out and paints the whole tree; only the blit is incremental.
