import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LuaFactory } from "wasmoon";

const bios = readFileSync(join(import.meta.dirname, "..", "lua", "emulator.lua"), "utf8");

/** A CC event to inject, `at` milliseconds after the program starts. */
export interface ScheduledEvent {
  readonly at: number;
  readonly event: readonly [name: string, ...params: ReadonlyArray<string | number | boolean>];
}

/** What a program printed, line by line, including the emulator's report and final screens. */
export interface Emulated {
  readonly output: ReadonlyArray<string>;
}

const luaValue = (value: string | number | boolean) =>
  typeof value === "string" ? JSON.stringify(value) : String(value);

const luaEvents = (events: ReadonlyArray<ScheduledEvent>) =>
  `return {${events.map(({ at, event }) => `{ at = ${at}, ${event.map(luaValue).join(", ")} }`).join(", ")}}`;

const show = (value: unknown) => {
  if (value === undefined || value === null) {
    return "nil";
  }

  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : `<${typeof value}>`;
};

/**
 * Runs a built program in Lua 5.4 (wasmoon) under `lua/emulator.lua`, a stand-in for CC's bios and
 * event queue with a fake terminal and a monitor on `top`. While the program waits, time jumps to
 * the next timer or event, so long sleeps finish at once. Not Cobalt: confirm VM-specific behaviour
 * on CC itself.
 */
export const emulate = async (
  code: string,
  options: { readonly events?: ReadonlyArray<ScheduledEvent> } = {},
) => {
  const lua = await new LuaFactory().createEngine();

  const output: Array<string> = [];

  try {
    lua.global.set("print", (...values: ReadonlyArray<unknown>) => {
      output.push(values.map(show).join("\t"));
    });

    lua.global.set("__nanoTime", () => performance.now());

    lua.global.set("__bios", bios);

    lua.global.set("__program", code);

    lua.global.set("__events", luaEvents(options.events ?? []));

    await lua.doString(`
      local driver = assert(load(__bios, "=emulator"))()
      local program = assert(load(__program, "=program"))
      driver(program, assert(load(__events, "=events"))())
    `);
  } finally {
    lua.global.close();
  }

  return { output } satisfies Emulated;
};
