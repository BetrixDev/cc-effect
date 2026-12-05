import * as Stream from "effect/Stream";
import * as Events from "../Events.ts";

/** Peripherals as they are attached, by name (a side, or a name on a wired network). */
export const attached: Stream.Stream<{ readonly name: string }> = Events.stream("peripheral").pipe(
  Stream.map(([, name]) => ({ name: String(name) })),
);

/** Peripherals as they are detached, by name. */
export const detached: Stream.Stream<{ readonly name: string }> = Events.stream("peripheral_detach").pipe(
  Stream.map(([, name]) => ({ name: String(name) })),
);
