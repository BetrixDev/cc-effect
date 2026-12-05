// Peripherals: lookups that fail with a typed error, and attach/detach events as Streams.
import * as Data from "../effect/Data.ts"
import * as Effect from "../effect/Effect.ts"
import * as Stream from "../effect/Stream.ts"
import * as Events from "./Events.ts"
import "./globals.ts"

/** No attached peripheral matched the requested type. */
export class PeripheralNotFound extends Data.TaggedError("PeripheralNotFound")<{ readonly type: string }> {}

/** The first attached peripheral of this type (`peripheral.find`), or `PeripheralNotFound`. */
export const find = <A = unknown>(type: string): Effect.Effect<A, PeripheralNotFound> =>
  Effect.suspend(() => {
    const found = peripheral.find(type)
    return found === undefined || found === null
      ? Effect.fail(new PeripheralNotFound({ type }))
      : Effect.succeed(found as A)
  })

/** Names (sides or network names) of peripherals as they are attached. */
export const attached: Stream.Stream<string> = Events.events("peripheral").pipe(Stream.map(([, name]) => String(name)))

/** Names of peripherals as they are detached. */
export const detached: Stream.Stream<string> = Events.events("peripheral_detach").pipe(
  Stream.map(([, name]) => String(name)),
)
