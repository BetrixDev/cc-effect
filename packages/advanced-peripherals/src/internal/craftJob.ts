import { Lua, Peripheral, Raw } from "@cc-effect/cc";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { CraftingFailed, craftingEvents } from "../storage/CraftingJob.ts";
import type { CraftingJob, CraftingStatus } from "../storage/CraftingJob.ts";
import type { Stack } from "../types/stacks.ts";
import { decodeOr } from "./call.ts";
import { stack } from "./decode.ts";

type Fn<A> = (this: void) => A;

/** The Lua object AP returns for a job: a table of functions. */
export interface LuaCraftJob {
  readonly getId: Fn<number>;
  readonly isDone: Fn<boolean>;
  readonly isCanceled: Fn<boolean>;
  readonly isCraftingStarted: Fn<boolean>;
  readonly isCalculationStarted: Fn<boolean>;
  readonly isCalculationNotSuccessful: Fn<boolean>;
  readonly hasErrorOccurred: Fn<boolean>;
  readonly getDebugMessage: Fn<string | undefined>;
  readonly getRequestedItem: Fn<Lua.LuaValue>;
  readonly getTotalItems: Fn<number>;
  readonly getItemProgress: Fn<number>;
  readonly getEmittedItems: Fn<Lua.LuaValue>;
  readonly getUsedItems: Fn<Lua.LuaValue>;
  readonly getMissingItems: Fn<Lua.LuaValue>;
  readonly getFinalOutput: Fn<Lua.LuaValue>;
  readonly cancel: Fn<boolean>;
}

const isLuaCraftJob = (value: Lua.LuaValue | LuaCraftJob): value is LuaCraftJob =>
  typeof value === "object" && typeof value["getId"] === "function";

/** AP's job object, as a decoder. */
export const luaCraftJob = (value: Lua.LuaValue): Option.Option<LuaCraftJob> =>
  isLuaCraftJob(value) ? Option.some(value) : Option.none();

const stacks = Lua.array(stack);

const none = (): ReadonlyArray<Stack> => [];

/** Wraps AP's job object for the bridge `bridge`, whose events have `prefix`. */
export const craftingJob = (
  bridge: string,
  prefix: "ae" | "rs",
  job: LuaCraftJob,
): Effect.Effect<CraftingJob, Peripheral.PeripheralCallError> => {
  const run = <A>(method: string, f: Fn<A>) =>
    Raw.call(f).pipe(
      Effect.mapError(
        (error) => new Peripheral.PeripheralCallError({ peripheral: bridge, method, message: error.message }),
      ),
    );

  const read = <A>(method: string, f: Fn<Lua.LuaValue>, decode: Lua.Decoder<A>) =>
    Effect.flatMap(run(method, f), (result) => decodeOr(bridge, method, decode, result));

  const list = (method: string, f: Fn<Lua.LuaValue>) =>
    Effect.map(read(method, f, Lua.optional(stacks)), Option.getOrElse(none));

  return Effect.map(
    run("getId", () => job.getId()),
    (id): CraftingJob => {
      const status = run("status", (): CraftingStatus => {
        const message = job.getDebugMessage();
        const done = job.isDone();

        return {
          id,
          calculationStarted: job.isCalculationStarted(),
          calculationFailed: job.isCalculationNotSuccessful(),
          craftingStarted: job.isCraftingStarted(),
          done,
          canceled: job.isCanceled(),
          failed: !done && job.hasErrorOccurred() && message !== "JOB_DONE",
          message: Option.fromNullishOr(message),
          totalItems: job.getTotalItems(),
          progress: job.getItemProgress(),
        };
      });

      const missing = list("getMissingItems", () => job.getMissingItems());

      const failed = (current: CraftingStatus) =>
        Effect.flatMap(missing, (items) =>
          Effect.fail(
            new CraftingFailed({
              bridge,
              id,
              reason: Option.getOrElse(current.message, () => "UNKNOWN_ERROR"),
              missing: items,
            }),
          ),
        );

      const ended = (
        current: CraftingStatus,
      ): Effect.Effect<Option.Option<CraftingStatus>, CraftingFailed | Peripheral.PeripheralCallError> => {
        if (current.done) {
          return Effect.succeedSome(current);
        }

        if (current.canceled) {
          return Effect.fail(new CraftingFailed({ bridge, id, reason: "JOB_CANCELED", missing: [] }));
        }

        return current.failed || current.calculationFailed ? failed(current) : Effect.succeedNone;
      };

      const ownEvent = craftingEvents(prefix).pipe(
        Stream.filter((event) => event.id === id),
        Stream.runHead,
      );

      return {
        id,
        bridge,
        status,
        requested: read("getRequestedItem", () => job.getRequestedItem(), Lua.optional(stack)),
        missing,
        used: list("getUsedItems", () => job.getUsedItems()),
        emitted: list("getEmittedItems", () => job.getEmittedItems()),
        output: read("getFinalOutput", () => job.getFinalOutput(), Lua.optional(stack)),
        cancel: run("cancel", () => job.cancel()),
        await: (options) => {
          const wait = Effect.timeoutOption(ownEvent, options?.poll ?? Duration.seconds(2));

          const loop: Effect.Effect<CraftingStatus, CraftingFailed | Peripheral.PeripheralCallError> =
            Effect.flatMap(
              Effect.flatMap(status, ended),
              Option.match({
                onSome: Effect.succeed,
                onNone: () => Effect.flatMap(wait, () => loop),
              }),
            );

          return loop;
        },
      };
    },
  );
};
