import * as Option from "effect/Option";
import type { ControllerAxis, ControllerButton, ControllerState } from "../controller/state.ts";

/** The mod's button numbers, from 1, in order. */
export const buttonNames: ReadonlyArray<ControllerButton> = [
  "a",
  "b",
  "x",
  "y",
  "leftBumper",
  "rightBumper",
  "back",
  "start",
  "guide",
  "leftStick",
  "rightStick",
  "dpadUp",
  "dpadRight",
  "dpadDown",
  "dpadLeft",
];

/** The mod's axis numbers, from 1, in order. */
export const axisNames: ReadonlyArray<ControllerAxis> = [
  "leftX",
  "leftY",
  "rightX",
  "rightY",
  "leftTrigger",
  "rightTrigger",
];

/**
 * Reads every button and axis of the controller `name`, in one go on the computer thread (none of
 * its methods need the main thread). Axes inside `deadzone` read 0.
 */
export const readState = (name: string, deadzone: number): ControllerState => {
  const button = (index: number) => {
    const [value]: Array<unknown> = peripheral.call(name, "getButton", index);

    return value === true;
  };

  const axis = (index: number) => {
    const [value]: Array<unknown> = peripheral.call(name, "getAxis", index);
    const number = typeof value === "number" ? value : 0;

    return Math.abs(number) < deadzone ? 0 : number;
  };

  const [user]: Array<unknown> = peripheral.call(name, "getUserUUID");

  return {
    user: typeof user === "string" ? Option.some(user) : Option.none(),
    buttons: {
      a: button(1),
      b: button(2),
      x: button(3),
      y: button(4),
      leftBumper: button(5),
      rightBumper: button(6),
      back: button(7),
      start: button(8),
      guide: button(9),
      leftStick: button(10),
      rightStick: button(11),
      dpadUp: button(12),
      dpadRight: button(13),
      dpadDown: button(14),
      dpadLeft: button(15),
    },
    axes: {
      leftX: axis(1),
      leftY: axis(2),
      rightX: axis(3),
      rightY: axis(4),
      leftTrigger: axis(5),
      rightTrigger: axis(6),
    },
  };
};

/** Whether two states read the same. */
export const sameState = (a: ControllerState, b: ControllerState): boolean =>
  Option.getOrUndefined(a.user) === Option.getOrUndefined(b.user) &&
  buttonNames.every((name) => a.buttons[name] === b.buttons[name]) &&
  axisNames.every((name) => a.axes[name] === b.axes[name]);
