import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";

/** The printer couldn't start a page: out of paper or ink (the levels when it tried). */
export class PrinterUnavailable extends Data.TaggedError("PrinterUnavailable")<{
  readonly peripheral: string;
  readonly ink: number;
  readonly paper: number;
}> {}

/** The printer couldn't finish the page: its output tray is full. */
export class PrinterPageError extends Data.TaggedError("PrinterPageError")<{ readonly peripheral: string }> {}

/** A page being printed. Positions count from 1, 1. */
export interface Page {
  /** Writes `text` at the cursor, without wrapping. */
  readonly write: (text: string) => Effect.Effect<void, PeripheralFailure>;
  /** Writes `text` from the cursor, wrapping at word boundaries, then moves to the next line. */
  readonly print: (text: string) => Effect.Effect<void, PeripheralFailure>;
  readonly setCursorPos: (x: number, y: number) => Effect.Effect<void, PeripheralFailure>;
  readonly cursor: Effect.Effect<{ readonly x: number; readonly y: number }, PeripheralFailure>;
  readonly size: Effect.Effect<{ readonly width: number; readonly height: number }, PeripheralFailure>;
}

/** A printer (`printer`). */
export interface Printer {
  readonly name: string;
  readonly ink: Effect.Effect<number, PeripheralFailure>;
  readonly paper: Effect.Effect<number, PeripheralFailure>;
  /**
   * Prints one page, titled `title`: starts it, runs `use` with it, and ends it however `use`
   * finishes. `printer.page("Report")((page) => page.print("..."))`.
   */
  readonly page: (
    title?: string,
  ) => <A, E, R>(
    use: (page: Page) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E | PrinterUnavailable | PrinterPageError | PeripheralFailure, R>;
}

const pair = (values: ReadonlyArray<unknown>) => {
  const [first, second] = values;

  return typeof first === "number" && typeof second === "number"
    ? ([first, second] as const)
    : ([1, 1] as const);
};

const lines = (text: string, width: number, startX: number) => {
  const result: Array<string> = [];
  let line = "";
  let room = width - startX + 1;

  for (const word of text.split(" ")) {
    const next = line === "" ? word : `${line} ${word}`;

    if (next.length <= room || line === "") {
      line = next;
    } else {
      result.push(line);

      line = word;

      room = width;
    }

    while (line.length > room) {
      result.push(line.slice(0, room));

      line = line.slice(room);

      room = width;
    }
  }

  return [...result, line];
};

const pageOf = (device: Device): Page => {
  const cursor = Effect.map(device.call("getCursorPos"), (values) => {
    const [x, y] = pair(values);

    return { x, y };
  });

  const size = Effect.map(device.call("getPageSize"), (values) => {
    const [width, height] = pair(values);

    return { width, height };
  });

  const write = (text: string) => device.run("write", text);

  const setCursorPos = (x: number, y: number) => device.run("setCursorPos", x, y);

  return {
    write,
    setCursorPos,
    cursor,
    size,
    print: (text) =>
      Effect.all([cursor, size]).pipe(
        Effect.flatMap(([at, { width }]) =>
          Effect.forEach(
            lines(text, width, at.x),
            (line, i) => Effect.andThen(i === 0 ? Effect.void : setCursorPos(1, at.y + i), write(line)),
            { discard: true },
          ).pipe(
            Effect.andThen(cursor),
            Effect.flatMap(({ y }) => setCursorPos(1, y + 1)),
          ),
        ),
      ),
  };
};

const printer = (device: Device): Printer => {
  const ink = device.get(Decode.number, "getInkLevel");

  const paper = device.get(Decode.number, "getPaperLevel");

  const start = (title: string | undefined) =>
    device.get(Decode.boolean, "newPage").pipe(
      Effect.flatMap((started) =>
        started
          ? Effect.void
          : Effect.flatMap(
              Effect.all({ ink, paper }),
              (levels) => new PrinterUnavailable({ peripheral: device.name, ...levels }),
            ),
      ),
      Effect.andThen(title === undefined ? Effect.void : device.run("setPageTitle", title)),
    );

  const end = Effect.flatMap(device.get(Decode.boolean, "endPage"), (ended) =>
    ended ? Effect.void : Effect.fail(new PrinterPageError({ peripheral: device.name })),
  );

  return {
    name: device.name,
    ink,
    paper,
    page: (title) => (use) =>
      Effect.uninterruptibleMask((restore) =>
        start(title).pipe(
          Effect.andThen(Effect.exit(restore(use(pageOf(device))))),
          Effect.flatMap((exit) => Effect.andThen(end, exit)),
        ),
      ),
  };
};

export const Printer = kind("printer", printer);
