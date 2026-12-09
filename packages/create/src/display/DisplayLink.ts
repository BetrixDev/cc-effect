import type { Lua } from "@cc-effect/cc";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";

/** How much text a Display Link's target holds. */
export interface DisplaySize {
  readonly rows: number;
  readonly columns: number;
}

/**
 * A Display Link (`Create_DisplayLink`) with a computer as its source: text written to it shows on
 * its target (a Display Board, sign, lectern, Nixie Tubes, ...) once `update` runs. Its cursor is
 * shared by every computer attached to it.
 */
export interface DisplayLink {
  readonly name: string;
  /** The target's size, asked of the target each time. */
  readonly size: Effect.Effect<DisplaySize, CreateFailure>;
  /** 1-based, like `term`. */
  readonly cursor: Effect.Effect<{ readonly x: number; readonly y: number }, CreateFailure>;
  readonly setCursor: (x: number, y: number) => Effect.Effect<void, CreateFailure>;
  /** Writes at the cursor and moves it along. Any UTF-8 text, not only ASCII. */
  readonly write: (text: string) => Effect.Effect<void, CreateFailure>;
  readonly clearLine: Effect.Effect<void, CreateFailure>;
  readonly clear: Effect.Effect<void, CreateFailure>;
  /** Sends what was written to the target. */
  readonly update: Effect.Effect<void, CreateFailure>;
  /** Replaces the whole text with `lines`, one per row, and updates the target. */
  readonly show: (lines: ReadonlyArray<string>) => Effect.Effect<void, CreateFailure>;
}

const pair = (values: ReadonlyArray<Lua.LuaValue>) => {
  const [first, second] = values;

  return typeof first === "number" && typeof second === "number"
    ? Option.some([first, second] as const)
    : Option.none();
};

const write = (device: CreateDevice) => (text: string) => {
  const bytes = [...string.byte(text, 1, -1)];

  return bytes.some((byte) => byte > 127) ? device.run("writeBytes", bytes) : device.run("write", text);
};

const setCursor = (device: CreateDevice) => (x: number, y: number) =>
  x >= 1 && y >= 1 && Math.floor(x) === x && Math.floor(y) === y
    ? device.run("setCursorPos", x, y)
    : device.invalid("setCursorPos", `cursor position must be whole numbers from 1, got ${x}, ${y}`);

export const DisplayLink = createKind("Create_DisplayLink", (device): DisplayLink => {
  const update = device.run("update");
  const clear = device.run("clear");

  return {
    name: device.name,
    size: device.getAll(
      (values) => Option.map(pair(values), ([rows, columns]) => ({ rows, columns })),
      "getSize",
    ),
    cursor: device.getAll((values) => Option.map(pair(values), ([x, y]) => ({ x, y })), "getCursorPos"),
    setCursor: setCursor(device),
    write: write(device),
    clearLine: device.run("clearLine"),
    clear,
    update,
    show: (lines) =>
      Effect.gen(function* () {
        yield* clear;

        for (let index = 0; index < lines.length; index++) {
          yield* setCursor(device)(1, index + 1);

          yield* write(device)(lines[index] ?? "");
        }

        yield* update;
      }),
  };
});
