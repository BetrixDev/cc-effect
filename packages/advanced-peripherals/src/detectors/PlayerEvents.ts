import { Events } from "@cc-effect/cc";
import * as Stream from "effect/Stream";

/** A player joining or leaving, and the dimension they were in. */
export interface PlayerJoin {
  readonly username: string;
  readonly dimension: string;
}

/** A player going from one dimension to another. */
export interface DimensionChange {
  readonly username: string;
  readonly from: string;
  readonly to: string;
}

const isString = (param: unknown): param is string => typeof param === "string";

const strings = (params: ReadonlyArray<unknown>): ReadonlyArray<string> | undefined =>
  params.every(isString) ? params : undefined;

const eventsOf = <A>(
  name: string,
  make: (params: ReadonlyArray<string>) => A | undefined,
): Stream.Stream<A> =>
  Events.stream(name).pipe(
    Stream.flatMap(([, ...params]) => {
      const values = strings(params);
      const made = values === undefined ? undefined : make(values);

      return Stream.fromIterable(made === undefined ? [] : [made]);
    }),
  );

/** Players joining the server, seen by any Player Detector. */
export const playerJoins: Stream.Stream<PlayerJoin> = eventsOf("playerJoin", ([username, dimension]) =>
  username === undefined || dimension === undefined ? undefined : { username, dimension },
);

/** Players leaving the server, seen by any Player Detector. */
export const playerLeaves: Stream.Stream<PlayerJoin> = eventsOf("playerLeave", ([username, dimension]) =>
  username === undefined || dimension === undefined ? undefined : { username, dimension },
);

/** Players changing dimension, seen by any Player Detector. */
export const dimensionChanges: Stream.Stream<DimensionChange> = eventsOf(
  "playerChangedDimension",
  ([username, from, to]) =>
    username === undefined || from === undefined || to === undefined ? undefined : { username, from, to },
);
