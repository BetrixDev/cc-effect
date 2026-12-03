import * as Stream from "effect/Stream";

/** A CC event as `os.pullEvent` returns it: the name, then its parameters. */
export type CcEvent = readonly [name: string, ...params: ReadonlyArray<unknown>];

/** The event loop's view of CC events (`__cc` in the toolchain's Lua runtime). */
export interface CcEventTarget {
  addEventListener(this: CcEventTarget, name: string, listener: (event: CcEvent) => void): void;
  removeEventListener(this: CcEventTarget, name: string, listener: (event: CcEvent) => void): void;
}

declare const __cc: CcEventTarget;

/** The event loop's event target, for code that registers listeners itself. */
export const target: CcEventTarget = __cc;

/** Every CC event with this name (`"redstone"`, `"char"`, `"modem_message"`, ...), as a Stream. */
export const stream = (name: string) => Stream.fromEventListener<CcEvent>(__cc, name);
