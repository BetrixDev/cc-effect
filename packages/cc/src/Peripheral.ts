import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Events from "./Events.ts";

/** No attached peripheral matched the requested type. */
export class PeripheralNotFound extends Data.TaggedError("PeripheralNotFound")<{ readonly type: string }> {}

const findWhere = <A extends IPeripheral>(type: string, guard: (p: IPeripheral) => p is A) =>
  Effect.suspend(() => {
    const [found] = peripheral.find(type);

    return found !== undefined && guard(found)
      ? Effect.succeed(found)
      : Effect.fail(new PeripheralNotFound({ type }));
  });

const any = (_p: IPeripheral): _p is IPeripheral => true;

const isMonitor = (p: IPeripheral): p is MonitorPeripheral => "setTextScale" in p;

/** The first attached peripheral of this type (`peripheral.find`), or `PeripheralNotFound`. */
export const find = (type: string) => findWhere(type, any);

/** The first attached monitor, or `PeripheralNotFound`. */
export const monitor: Effect.Effect<MonitorPeripheral, PeripheralNotFound> = findWhere("monitor", isMonitor);

/** Names (sides or network names) of peripherals as they are attached. */
export const attached: Stream.Stream<string> = Events.stream("peripheral").pipe(
  Stream.map(([, name]) => String(name)),
);

/** Names of peripherals as they are detached. */
export const detached: Stream.Stream<string> = Events.stream("peripheral_detach").pipe(
  Stream.map(([, name]) => String(name)),
);
