import type { ScheduledEvent } from "../emulate.ts";

/**
 * What `fixtures/events.ts` is fed: redstone, typing "hi!" (with a key press), then Ctrl+T. The first
 * comes 4 s in, so the program is listening even when a loaded machine is slow to start it (an
 * event nothing listens for is dropped, as in JS).
 */
export const fixtureEvents: ReadonlyArray<ScheduledEvent> = [
  { at: 4200, event: ["redstone"] },
  { at: 4500, event: ["char", "h"] },
  { at: 4600, event: ["key", 35, false] },
  { at: 4700, event: ["char", "i"] },
  { at: 4800, event: ["char", "!"] },
  { at: 7000, event: ["terminate"] },
];
