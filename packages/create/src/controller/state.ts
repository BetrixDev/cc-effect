import type * as Option from "effect/Option";

/**
 * A controller button, by its place on an Xbox-style gamepad: `a` is the bottom face button, `b` the
 * right one, `x` the left, `y` the top.
 */
export type ControllerButton =
  | "a"
  | "b"
  | "x"
  | "y"
  | "leftBumper"
  | "rightBumper"
  | "back"
  | "start"
  | "guide"
  | "leftStick"
  | "rightStick"
  | "dpadUp"
  | "dpadRight"
  | "dpadDown"
  | "dpadLeft";

/** A controller axis: the sticks' X and Y, and the triggers. */
export type ControllerAxis = "leftX" | "leftY" | "rightX" | "rightY" | "leftTrigger" | "rightTrigger";

/** Everything a controller reads at once. */
export interface ControllerState {
  /** The UUID of the player using it, `None` when nobody is. */
  readonly user: Option.Option<string>;
  readonly buttons: { readonly [B in ControllerButton]: boolean };
  /** Sticks -1 to 1, triggers 0 to 1. */
  readonly axes: { readonly [A in ControllerAxis]: number };
}

/** A button going down or coming up. */
export interface ButtonEvent {
  readonly _tag: "Pressed" | "Released";
  readonly button: ControllerButton;
}
