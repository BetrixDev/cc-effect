import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { api, typesOf } from "../internal/api.ts";
import { device } from "../internal/device.ts";
import { PeripheralNotFound, PeripheralTypeMismatch } from "./errors.ts";
import { attached } from "./events.ts";
import type { Kind } from "./kind.ts";

/** Narrows a lookup to peripherals whose names pass `filter`. */
export interface FindOptions {
  readonly filter?: ((name: string) => boolean) | undefined;
}

const handleOf = <A>(kind: Kind<A>, name: string): Effect.Effect<Option.Option<A>> =>
  Effect.suspend(() => {
    if (!kind.types.some((type) => api.hasType(name, type) === true)) {
      return Effect.succeedNone;
    }

    const found = device(name);

    return kind.accepts(found).pipe(
      Effect.orElseSucceed(() => false),
      Effect.map((accepted) => (accepted ? Option.some(kind.make(found)) : Option.none())),
    );
  });

/** Every attached peripheral of this kind, in `peripheral.getNames` order. */
export const findAll = <A>(kind: Kind<A>, options?: FindOptions): Effect.Effect<ReadonlyArray<A>> =>
  Effect.suspend(() =>
    Effect.forEach(
      api.getNames().filter((name) => options?.filter?.(name) ?? true),
      (name) => handleOf(kind, name),
    ),
  ).pipe(Effect.map((found) => found.flatMap(Option.toArray)));

/** The first attached peripheral of this kind, or `PeripheralNotFound`. */
export const find = <A>(kind: Kind<A>, options?: FindOptions): Effect.Effect<A, PeripheralNotFound> =>
  Effect.flatMap(findAll(kind, options), ([first]) =>
    first === undefined ? Effect.fail(new PeripheralNotFound({ type: kind.type })) : Effect.succeed(first),
  );

/** The peripheral attached under `name`, if it is of this kind. */
export const wrap = <A>(kind: Kind<A>, name: string) =>
  Effect.suspend((): Effect.Effect<A, PeripheralNotFound | PeripheralTypeMismatch> => {
    if (!api.isPresent(name)) {
      return Effect.fail(new PeripheralNotFound({ type: kind.type, peripheral: name }));
    }

    return handleOf(kind, name).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.mapError(
        () => new PeripheralTypeMismatch({ peripheral: name, expected: kind.type, actual: typesOf(name) }),
      ),
    );
  });

/**
 * A fresh handle each time a peripheral of this kind (or, with `name`, the one under that name) is
 * attached, starting with the one attached now, if any. For programs that should carry on once an
 * unplugged peripheral comes back.
 */
export const reconnecting = <A>(
  kind: Kind<A>,
  options?: { readonly name?: string | undefined },
): Stream.Stream<A> => {
  const name = options?.name;
  const now = name === undefined ? find(kind) : wrap(kind, name);

  const later = attached.pipe(
    Stream.filter((event) => name === undefined || event.name === name),
    Stream.mapEffect((event) => Effect.option(wrap(kind, event.name))),
  );

  return Stream.concat(Stream.fromEffect(Effect.option(now)), later).pipe(
    Stream.flatMap((found) => Stream.fromIterable(Option.toArray(found))),
  );
};
