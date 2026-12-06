import { Ui } from "@cc-effect/ui";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { compose, initialView } from "../board/compose.ts";
import type { View } from "../board/compose.ts";
import type { Colour, Line, Press, Segment } from "../board/segments.ts";
import type { Report } from "../board/report.ts";

const isObject = (value: unknown) => typeof value === "object" && value !== null;

const ReportSchema = Schema.declare((value: unknown): value is Report => isObject(value));
const ViewSchema = Schema.declare((value: unknown): value is View => isObject(value));
const PressSchema = Schema.declare((value: unknown): value is Press => isObject(value));

/** A report to draw, and the size of the screen to draw it on. */
export interface Frame {
  readonly report: Report;
  readonly width: number;
  readonly height: number;
}

const Msg = UiSchema.TaggedEnum({
  Framed: { report: ReportSchema, width: Schema.Finite, height: Schema.Finite },
  Pressed: { press: PressSchema },
});

type H = Ui.H<typeof Msg.Type>;

interface Run {
  readonly text: string;
  readonly fg: Colour | undefined;
  readonly bg: Colour | undefined;
  readonly press: Press | undefined;
}

const runs = (line: Line): ReadonlyArray<Run | Extract<Segment, { readonly _tag: "Bar" }>> => {
  const result: Array<Run | Extract<Segment, { readonly _tag: "Bar" }>> = [];

  for (const segment of line) {
    const last = result.at(-1);

    if (segment._tag === "Bar") {
      result.push(segment);
    } else if (
      last !== undefined &&
      !("_tag" in last) &&
      last.press === undefined &&
      segment.press === undefined &&
      last.fg === segment.fg &&
      last.bg === segment.bg
    ) {
      result[result.length - 1] = { ...last, text: `${last.text}${segment.text}` };
    } else {
      result.push({ text: segment.text, fg: segment.fg, bg: segment.bg, press: segment.press });
    }
  }

  return result;
};

const drawLine = (h: H, line: Line) =>
  h.box.style({ direction: "row", height: 1 }).children(
    ...runs(line).map((run) => {
      if ("_tag" in run) {
        return h.meter.style({ width: run.width, fg: run.fg, bg: "grey" }).value(run.fill);
      }

      const text = h.text
        .style({ width: run.text.length, fg: run.fg ?? "white", bg: run.bg ?? "black" })
        .children(run.text);

      return run.press === undefined ? text : text.on("press", Msg.Pressed({ press: run.press }));
    }),
  );

const pressed = (view: View, press: Press): View => {
  switch (press._tag) {
    case "Kind":
      return { ...view, storage: { ...view.storage, kind: press.kind, page: 0 } };
    case "Sort":
      return {
        ...view,
        storage: {
          ...view.storage,
          sort: press.key,
          descending: press.key === view.storage.sort ? !view.storage.descending : press.key === "count",
          page: 0,
        },
      };
    case "Page":
      return press.pager === "storage"
        ? { ...view, storage: { ...view.storage, page: view.storage.page + press.delta } }
        : press.pager === "crafting"
          ? { ...view, craftingPage: view.craftingPage + press.delta }
          : { ...view, rulesPage: view.rulesPage + press.delta };
    case "Section":
      return { ...view, section: press.section };
  }
};

/**
 * The Storage Brain board as an `effect/ui` component: it draws each `Frame` from `frames`, and
 * touches on tabs, sort buttons and page arrows change what it shows.
 */
export const dashboard = (frames: Stream.Stream<Frame>, first: Frame) =>
  Ui.component({
    name: "StorageBrain",
    model: Schema.Struct({
      frame: Schema.declare((value: unknown): value is Frame => isObject(value)),
      view: ViewSchema,
      seq: Schema.Finite,
    }),
    message: Msg,
  }).make({
    init: () => ({ frame: first, view: initialView, seq: first.report.shown.seq }),
    update: {
      Framed: ($, frame) => {
        const shown = frame.report.shown;

        if (shown.seq === $.model.seq) {
          return $.evolve({ frame: () => frame });
        }

        const storage = { ...$.model.view.storage, kind: shown.kind ?? $.model.view.storage.kind, page: 0 };

        return $.evolve({
          frame: () => frame,
          seq: () => shown.seq,
          view: () => ({ ...$.model.view, storage, section: "storage" as const }),
        });
      },
      Pressed: ($, { press }) => $.evolve({ view: (view) => pressed(view, press) }),
    },
    subscriptions: () => [
      Subscription.make(
        "frames",
        Stream.map(frames, (frame) => Msg.Framed(frame)),
      ),
    ],
    view: (h, { frame, view }) =>
      h.box.children(
        ...compose(frame.report, view, frame.width, frame.height)
          .slice(0, frame.height)
          .map((line) => drawLine(h, line)),
      ),
  });
