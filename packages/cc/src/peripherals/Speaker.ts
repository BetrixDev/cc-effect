import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";

/** The speaker can't take this now: 8 notes, or a sound, already played this tick. Retry next tick. */
export class SpeakerBusy extends Data.TaggedError("SpeakerBusy")<{ readonly peripheral: string }> {}

/** A note block instrument. */
export type Instrument =
  | "harp"
  | "basedrum"
  | "snare"
  | "hat"
  | "bass"
  | "flute"
  | "bell"
  | "guitar"
  | "chime"
  | "xylophone"
  | "iron_xylophone"
  | "cow_bell"
  | "didgeridoo"
  | "bit"
  | "banjo"
  | "pling";

/** A speaker (`speaker`): notes, sounds and raw audio. */
export interface Speaker {
  readonly name: string;
  /** `volume` 0..3 (default 1), `pitch` in semitones 0..24 (default 12). */
  readonly playNote: (note: {
    readonly instrument: Instrument;
    readonly volume?: number | undefined;
    readonly pitch?: number | undefined;
  }) => Effect.Effect<void, SpeakerBusy | PeripheralFailure>;
  /** A sound by id (`minecraft:entity.cat.ambient`); `volume` 0..3, `pitch` 0.5..2 (both default 1). */
  readonly playSound: (sound: {
    readonly name: string;
    readonly volume?: number | undefined;
    readonly pitch?: number | undefined;
  }) => Effect.Effect<void, SpeakerBusy | PeripheralFailure>;
  /**
   * Queues samples (-128..127, 48 kHz, at most 128 × 1024), waiting while the speaker's buffer is
   * full: completes once the speaker has taken them.
   */
  readonly playAudio: (
    samples: ReadonlyArray<number>,
    options?: { readonly volume?: number | undefined },
  ) => Effect.Effect<void, PeripheralFailure>;
  /** Plays each chunk of samples in turn, as fast as the speaker takes them. */
  readonly play: <E, R>(
    chunks: Stream.Stream<ReadonlyArray<number>, E, R>,
    options?: { readonly volume?: number | undefined },
  ) => Effect.Effect<void, E | PeripheralFailure, R>;
  /** Stops audio and clears the buffer. */
  readonly stop: Effect.Effect<void, PeripheralFailure>;
}

const accepted = (device: Device) => (played: boolean) =>
  played ? Effect.void : Effect.fail(new SpeakerBusy({ peripheral: device.name }));

const speaker = (device: Device): Speaker => {
  const emptied = device
    .events("speaker_audio_empty")
    .pipe(Stream.take(1), Stream.runDrain, Effect.timeoutOption("1 second"));

  const playAudio = (samples: ReadonlyArray<number>, options?: { readonly volume?: number | undefined }) =>
    device.get(Decode.boolean, "playAudio", samples, options?.volume ?? 1).pipe(
      Effect.tap((played) => (played ? Effect.void : emptied)),
      Effect.repeat({ until: (played) => played }),
      Effect.asVoid,
    );

  return {
    name: device.name,
    playNote: ({ instrument, volume, pitch }) =>
      Effect.flatMap(
        device.get(Decode.boolean, "playNote", instrument, volume ?? 1, pitch ?? 12),
        accepted(device),
      ),
    playSound: ({ name, volume, pitch }) =>
      Effect.flatMap(
        device.get(Decode.boolean, "playSound", name, volume ?? 1, pitch ?? 1),
        accepted(device),
      ),
    playAudio,
    play: (chunks, options) => Stream.runForEach(chunks, (samples) => playAudio(samples, options)),
    stop: device.run("stop"),
  };
};

export const Speaker = kind("speaker", speaker);
