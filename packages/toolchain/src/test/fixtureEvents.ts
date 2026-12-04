import type { ScheduledEvent } from "../emulate.ts";

/** What `fixtures/events.ts` is fed: redstone, typing "hi!" (with a key press), then Ctrl+T. */
export const fixtureEvents: ReadonlyArray<ScheduledEvent> = [
  { at: 1200, event: ["redstone"] },
  { at: 1500, event: ["char", "h"] },
  { at: 1600, event: ["key", 35, false] },
  { at: 1700, event: ["char", "i"] },
  { at: 1800, event: ["char", "!"] },
  { at: 4000, event: ["terminate"] },
];
