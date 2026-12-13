import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

/** A screen size in characters. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Where Snake is drawn: its new size each time it changes. The entry module provides it. */
export class Display extends Context.Service<Display, { readonly resizes: Stream.Stream<Size> }>()(
  "snake/Display",
) {
  /** A display that never changes size, such as the computer's own screen. */
  static readonly fixed = Layer.succeed(Display, { resizes: Stream.empty });

  /** A display that resizes when `resizes` says so, such as a monitor that is built bigger. */
  static readonly layer = (resizes: Stream.Stream<Size>) => Layer.succeed(Display, { resizes });
}
