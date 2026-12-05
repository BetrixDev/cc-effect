import type { ScheduledEvent } from "../emulate.ts";

const chars = (from: number, char: string) =>
  Array.from({ length: 17 }, (_, i): ScheduledEvent => ({ at: from + i * 50, event: ["char", char] }));

/**
 * What `fixtures/peripherals-spike.ts` is fed, counted from when it prints "spike ready": 17 `char`
 * events each while it is idle ("a"), while it makes bare main-thread calls back to back ("b", from
 * 2000 ms) and while it makes the same calls through `Raw.call` ("c", from about 4400 ms).
 */
export const spikeEvents: ReadonlyArray<ScheduledEvent> = [
  ...chars(1100, "a"),
  ...chars(2300, "b"),
  ...chars(4800, "c"),
];

/** `left` (the chest) goes once the benchmark is over, `front` (the drive) a second later. */
export const spikeDetaches = [
  { side: "left", at: 10_000 },
  { side: "front", at: 11_000 },
] as const;
