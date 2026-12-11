import { Ui } from "@cc-effect/ui";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import type { Config } from "./settings.ts";
import { screenOf } from "./screen.ts";
import type { Result, Row } from "./screen.ts";

/** What the board draws from: the settings, each board's result, and the claim's members if team-only. */
export interface Data {
  readonly config: Config;
  readonly results: ReadonlyArray<Result>;
  readonly members: ReadonlyArray<string> | undefined;
}

const isObject = (value: unknown) => typeof value === "object" && value !== null;

const DataSchema = Schema.declare((value: unknown): value is Data => isObject(value));

const Msg = UiSchema.TaggedEnum({
  Loaded: { data: DataSchema },
  Tick: { now: Schema.Finite },
  Next: {},
});

type H = Ui.H<typeof Msg.Type>;

const drawRow = (h: H, row: Row, width: number) =>
  h.box
    .style({ direction: "row", height: 1, gap: 1 })
    .children(
      h.text.style({ width: 4, textAlign: "right", fg: row.tone }).children(row.rank),
      h.text.style({ width: "fill", fg: row.online ? "lime" : row.tone }).children(row.name),
      h.text.style({ width, textAlign: "right", fg: row.tone }).children(row.value),
    );

/**
 * The leaderboard as an `effect/ui` component. Boards take turns, each for `config.seconds`;
 * touching the title bar skips to the next one.
 */
export const board = (data: Stream.Stream<Data>, first: Data, now: number) =>
  Ui.component({
    name: "Leaderboard",
    model: Schema.Struct({
      data: DataSchema,
      index: Schema.Finite,
      shown: Schema.Finite,
      now: Schema.Finite,
    }),
    message: Msg,
  }).make({
    init: () => ({ data: first, index: 0, shown: 0, now }),
    update: {
      Loaded: ($, { data: next }) =>
        $.evolve({ data: () => next, index: (index) => (index < next.config.boards.length ? index : 0) }),
      Tick: ($, { now: at }) => {
        const count = Math.max(1, $.model.data.config.boards.length);
        const done = $.model.shown + 1 >= $.model.data.config.seconds;

        return $.evolve({
          now: () => at,
          shown: (shown) => (done ? 0 : shown + 1),
          index: (index) => (done ? (index + 1) % count : index),
        });
      },
      Next: ($) =>
        $.evolve({
          shown: () => 0,
          index: (index) => (index + 1) % Math.max(1, $.model.data.config.boards.length),
        }),
    },
    subscriptions: () => [
      Subscription.make(
        "data",
        Stream.map(data, (next) => Msg.Loaded({ data: next })),
      ),
      Subscription.make(
        "tick",
        Stream.tick("1 second").pipe(Stream.map(() => Msg.Tick({ now: os.epoch("utc") }))),
      ),
    ],
    view: (h, { data: current, index, now: at }) => {
      const { config } = current;
      const shown = config.boards[index];

      if (shown === undefined) {
        return h.box.children(h.text.style({ fg: "red" }).children("No boards: run leaderboard reset"));
      }

      const screen = screenOf({
        board: shown,
        result: current.results[index],
        index,
        count: config.boards.length,
        rows: config.rows,
        now: at,
        members: current.members,
      });

      const width = Math.max(4, ...screen.rows.map((row) => row.value.length));

      return h.box.children(
        h.box
          .style({ direction: "row", justify: "between", bg: "blue", padding: [0, 1], height: 1 })
          .children(h.text.style({ width: "fill" }).children(screen.title), h.text(screen.position))
          .on("press", Msg.Next()),
        h.box
          .style({ padding: [0, 1], height: "fill" })
          .children(
            ...screen.rows.map((row) => drawRow(h, row, width)),
            ...(screen.note === undefined ? [] : [h.text.style({ fg: "lightGrey" }).children(screen.note)]),
          ),
        h.box
          .style({ padding: [0, 1], height: 1 })
          .children(h.text.style({ fg: "grey" }).children(screen.footer)),
      );
    },
  });
