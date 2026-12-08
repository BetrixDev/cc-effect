import type { Peripheral } from "@cc-effect/cc";

/** Whether the peripheral has `method`: tells Advanced Peripherals versions apart. */
export const hasMethod = (device: Peripheral.Device, method: string) =>
  (peripheral.getMethods(device.name) ?? []).includes(method);

/** Whether `value` looks like a UUID: AP 0.8 starts its player events with one. */
export const isUuid = (value: string) =>
  value.length === 36 && value.charAt(8) === "-" && value.charAt(23) === "-";
