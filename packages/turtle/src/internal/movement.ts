import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type { MoveError } from "../errors/failures.ts";
import type { Move } from "../types.ts";
import type { Ctx } from "./context.ts";
import { moveFailure } from "./reasons.ts";

export const movement = (ctx: Ctx) => {
  const move = (direction: Move, blocks = 1): Effect.Effect<void, MoveError> =>
    ctx.locked(
      Effect.gen(function* () {
        for (let moved = 0; moved < blocks; moved++) {
          const refused = yield* ctx.attempt(direction);

          if (Option.isSome(refused)) {
            return yield* moveFailure(direction, moved, refused.value);
          }
        }
      }),
    );

  const turnLeft = ctx.locked(Effect.asVoid(ctx.call("turnLeft")));

  const turnRight = ctx.locked(Effect.asVoid(ctx.call("turnRight")));

  return {
    move,
    forward: (blocks?: number) => move("forward", blocks),
    back: (blocks?: number) => move("back", blocks),
    up: (blocks?: number) => move("up", blocks),
    down: (blocks?: number) => move("down", blocks),
    turnLeft,
    turnRight,
    turnAround: ctx.locked(Effect.andThen(turnRight, turnRight)),
  };
};
