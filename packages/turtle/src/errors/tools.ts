import * as Data from "effect/Data";
import type { Direction, ToolSide } from "../types.ts";

/** No tool equipped (on `tool`'s side, if one was named) can dig or attack. */
export class NoTool extends Data.TaggedError("NoTool")<{
  readonly action: "dig" | "attack";
  readonly tool?: ToolSide | undefined;
}> {}

/** The block can't be broken: bedrock, a protected area, or a block the tool can't harvest. */
export class Unbreakable extends Data.TaggedError("Unbreakable")<{
  readonly direction: Direction;
  readonly message: string;
}> {}

/** The item isn't a turtle upgrade, so it can't be equipped. */
export class NotAnUpgrade extends Data.TaggedError("NotAnUpgrade")<{ readonly slot: number }> {}

/** CC refused for a reason this library doesn't know: `message` is CC's reason. */
export class TurtleActionFailed extends Data.TaggedError("TurtleActionFailed")<{
  readonly action: string;
  readonly message: string;
}> {}

/** The program isn't running on a turtle: there is no `turtle` API. */
export class NotATurtle extends Data.TaggedError("NotATurtle") {}
