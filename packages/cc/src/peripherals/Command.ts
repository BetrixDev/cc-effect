import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Decode from "../internal/decode.ts";
import type { PeripheralFailure } from "../peripheral/errors.ts";
import { kind } from "../peripheral/kind.ts";
import type { Device } from "../peripheral/kind.ts";

/** The command block's command failed, with the game's message if it gave one. */
export class CommandFailed extends Data.TaggedError("CommandFailed")<{
  readonly peripheral: string;
  readonly message: Option.Option<string>;
}> {}

/** A command block (`command`); only available when the server enables `enable_command_block`. */
export interface Command {
  readonly name: string;
  readonly command: Effect.Effect<string, PeripheralFailure>;
  readonly setCommand: (command: string) => Effect.Effect<void, PeripheralFailure>;
  /** Runs the block's command. */
  readonly run: Effect.Effect<void, CommandFailed | PeripheralFailure>;
}

const command = (device: Device): Command => ({
  name: device.name,
  command: device.get(Decode.string, "getCommand"),
  setCommand: (text) => device.run("setCommand", text),
  run: Effect.flatMap(device.call("runCommand"), ([ok, message]) =>
    ok === true
      ? Effect.void
      : Effect.fail(
          new CommandFailed({
            peripheral: device.name,
            message: typeof message === "string" ? Option.some(message) : Option.none(),
          }),
        ),
  ),
});

export const Command = kind("command", command);
