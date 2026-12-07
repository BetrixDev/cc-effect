import { Events } from "@cc-effect/cc";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { isUuid } from "../internal/versions.ts";

/** A player joining or leaving, and the dimension they were in. */
export interface PlayerJoin {
  readonly username: string;
  /** Advanced Peripherals 0.8 and later say. */
  readonly uuid: Option.Option<string>;
  readonly dimension: string;
}

/** A player going from one dimension to another. */
export interface DimensionChange {
  readonly username: string;
  /** Advanced Peripherals 0.8 and later say. */
  readonly uuid: Option.Option<string>;
  readonly from: string;
  readonly to: string;
}

const isString = (param: unknown): param is string => typeof param === "string";

const strings = (params: ReadonlyArray<unknown>): ReadonlyArray<string> | undefined =>
  params.every(isString) ? params : undefined;

const eventsOf = <A>(
  name: string,
  make: (params: ReadonlyArray<string>, uuid: Option.Option<string>) => A | undefined,
): Stream.Stream<A> =>
  Events.stream(name).pipe(
    Stream.flatMap(([, ...params]) => {
      const values = strings(params);
      const [first, ...rest] = values ?? [];
      const modern = first !== undefined && isUuid(first);

      const made =
        values === undefined
          ? undefined
          : modern
            ? make(rest, Option.some(first))
            : make(values, Option.none());

      return Stream.fromIterable(made === undefined ? [] : [made]);
    }),
  );

/** Players joining the server, seen by any Player Detector. */
export const playerJoins: Stream.Stream<PlayerJoin> = eventsOf("playerJoin", ([username, dimension], uuid) =>
  username === undefined || dimension === undefined ? undefined : { username, uuid, dimension },
);

/** Players leaving the server, seen by any Player Detector. */
export const playerLeaves: Stream.Stream<PlayerJoin> = eventsOf(
  "playerLeave",
  ([username, dimension], uuid) =>
    username === undefined || dimension === undefined ? undefined : { username, uuid, dimension },
);

/** Players changing dimension, seen by any Player Detector. */
export const dimensionChanges: Stream.Stream<DimensionChange> = eventsOf(
  "playerChangedDimension",
  ([username, from, to], uuid) =>
    username === undefined || from === undefined || to === undefined
      ? undefined
      : { username, uuid, from, to },
);
