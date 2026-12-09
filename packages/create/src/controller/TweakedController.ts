import { Events, Lua, Peripheral, Raw } from "@cc-effect/cc";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import { createKind } from "../internal/call.ts";
import type { CreateDevice } from "../internal/call.ts";
import type { CreateFailure } from "../types/errors.ts";
import { axisNames, buttonNames, readState, sameState } from "../internal/controller.ts";
import type { ButtonEvent, ControllerAxis, ControllerButton, ControllerState } from "./state.ts";

/** A player taking a controller (`Started`) or letting go of it (`Stopped`). */
export interface ControllerUse {
  readonly _tag: "Started" | "Stopped";
  /** The player's UUID; `None` if the mod didn't say. */
  readonly player: Option.Option<string>;
}

/** How a controller is polled. */
export interface PollOptions {
  /** Between polls; one game tick (50 ms) by default. */
  readonly every?: Duration.Input | undefined;
  /** Axis values closer to 0 than this read as 0; 0.05 by default. */
  readonly deadzone?: number | undefined;
}

/**
 * A Tweaked Lectern Controller from Create: Tweaked Controllers (`tweaked_controller`): a gamepad
 * (or keyboard) a player is using at a lectern. Buttons and axes have no events, so `states` and
 * `buttonEvents` poll. Sticks read -1 to 1 (up is negative on most gamepads), triggers 0 to 1.
 */
export interface TweakedController {
  readonly name: string;
  /** The UUID of the player using it, `None` when nobody is. */
  readonly user: Effect.Effect<Option.Option<string>, CreateFailure>;
  readonly button: (button: ControllerButton) => Effect.Effect<boolean, CreateFailure>;
  readonly axis: (axis: ControllerAxis) => Effect.Effect<number, CreateFailure>;
  /** Everything at once, in one call. */
  readonly state: Effect.Effect<ControllerState, CreateFailure>;
  /**
   * Axes at full float precision instead of the 1/15 steps redstone uses. The mod sends more per
   * update with it on; `states` turns it on.
   */
  readonly fullPrecision: Effect.Effect<boolean, CreateFailure>;
  readonly setFullPrecision: (on: boolean) => Effect.Effect<void, CreateFailure>;
  /** The state each time it changes, starting with the current one. */
  readonly states: (options?: PollOptions) => Stream.Stream<ControllerState, CreateFailure>;
  /** Buttons pressed and released. */
  readonly buttonEvents: (options?: PollOptions) => Stream.Stream<ButtonEvent, CreateFailure>;
  /**
   * Players starting and stopping using any controller attached to this computer: the mod doesn't
   * say which one.
   */
  readonly uses: Stream.Stream<ControllerUse>;
}

const stateOf = (device: CreateDevice, deadzone: number) =>
  Raw.call(() => readState(device.name, deadzone)).pipe(
    Effect.mapError(
      (error) =>
        new Peripheral.PeripheralCallError({
          peripheral: device.name,
          method: "getButton",
          message: error.message,
        }),
    ),
  );

const pressed = ([previous, current]: readonly [Option.Option<ControllerState>, ControllerState]) =>
  buttonNames.flatMap((button): ReadonlyArray<ButtonEvent> => {
    const before = Option.match(previous, { onNone: () => false, onSome: (state) => state.buttons[button] });
    const now = current.buttons[button];

    if (before === now) {
      return [];
    }

    return [{ _tag: now ? "Pressed" : "Released", button }];
  });

const uses = (event: string, tag: ControllerUse["_tag"]) =>
  Events.stream(event).pipe(
    Stream.map(([, player]): ControllerUse => ({
      _tag: tag,
      player: typeof player === "string" ? Option.some(player) : Option.none(),
    })),
  );

export const TweakedController = createKind("tweaked_controller", (device): TweakedController => {
  const setFullPrecision = (on: boolean) => device.run("setFullPrecision", on);

  const states = (options?: PollOptions) =>
    Stream.unwrap(
      Effect.as(
        setFullPrecision(true),
        Stream.fromEffectSchedule(
          stateOf(device, options?.deadzone ?? 0.05),
          Schedule.spaced(options?.every ?? "50 millis"),
        ).pipe(Stream.changesWith(sameState)),
      ),
    );

  return {
    name: device.name,
    user: device.get(Lua.optional(Lua.string), "getUserUUID"),
    button: (button) => device.get(Lua.boolean, "getButton", buttonNames.indexOf(button) + 1),
    axis: (axis) => device.get(Lua.number, "getAxis", axisNames.indexOf(axis) + 1),
    state: stateOf(device, 0),
    fullPrecision: device.get(Lua.boolean, "isFullPrecision"),
    setFullPrecision,
    states,
    buttonEvents: (options) =>
      states(options).pipe(
        Stream.zipWithPrevious,
        Stream.flatMap((pair) => Stream.fromIterable(pressed(pair))),
      ),
    uses: Stream.merge(uses("controller_start_using", "Started"), uses("controller_stop_using", "Stopped")),
  };
});
