import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as Decode from "../internal/decode.ts";
import type { LuaValue } from "../internal/lua.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";

/** The disk in a drive. A floppy has an id and a mount path; a music disc has an audio title. */
export interface Disk {
  readonly id: Option.Option<number>;
  readonly label: Option.Option<string>;
  /** Where its files are, such as `disk` or `disk2`. */
  readonly mountPath: Option.Option<string>;
  readonly audioTitle: Option.Option<string>;
}

/** A disk drive (`drive`). Every call yields a tick. */
export interface Drive {
  readonly name: string;
  /** The disk in the drive, or `None` when it's empty. */
  readonly disk: Effect.Effect<Option.Option<Disk>, PeripheralFailure>;
  /** Each disk inserted into, or ejected from, this drive. */
  readonly changes: Stream.Stream<"inserted" | "ejected">;
  /** Labels the disk, or clears its label with `None`. */
  readonly setLabel: (label: Option.Option<string>) => Effect.Effect<void, PeripheralFailure>;
  readonly eject: Effect.Effect<void, PeripheralFailure>;
  readonly playAudio: Effect.Effect<void, PeripheralFailure>;
  readonly stopAudio: Effect.Effect<void, PeripheralFailure>;
}

const anything = (value: LuaValue) => Option.some(value);

const drive = (device: Device): Drive => ({
  name: device.name,
  disk: Effect.flatMap(device.get(Decode.boolean, "isDiskPresent"), (present) =>
    present
      ? Effect.all(
          {
            id: device.get(Decode.optional(Decode.number), "getDiskID"),
            label: device.get(Decode.optional(Decode.string), "getDiskLabel"),
            mountPath: device.get(Decode.optional(Decode.string), "getMountPath"),
            audioTitle: Effect.map(device.get(anything, "getAudioTitle"), Decode.string),
          },
          { concurrency: "unbounded" },
        ).pipe(Effect.asSome)
      : Effect.succeedNone,
  ),
  changes: Stream.merge(
    device.events("disk").pipe(Stream.map(() => "inserted" as const)),
    device.events("disk_eject").pipe(Stream.map(() => "ejected" as const)),
  ),
  setLabel: (label) =>
    Option.match(label, {
      onNone: () => device.run("setDiskLabel"),
      onSome: (text) => device.run("setDiskLabel", text),
    }),
  eject: device.run("ejectDisk"),
  playAudio: device.run("playAudio"),
  stopAudio: device.run("stopAudio"),
});

export const Drive = kind("drive", drive);
