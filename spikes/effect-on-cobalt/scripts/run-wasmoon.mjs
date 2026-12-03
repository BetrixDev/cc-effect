// Runs .work/bundle.lua in wasmoon (Lua 5.4 in WASM) under cobalt/ccbios.lua. Quicker to iterate on
// than Cobalt, but a different VM: confirm results with spike:cobalt.
import { LuaFactory } from "wasmoon";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const work = join(root, ".work");
const bundle = process.argv[2] ?? join(work, "bundle.lua");
const events = join(work, "events.lua");

const lua = await new LuaFactory().createEngine();
const show = (x) => (x === undefined || x === null ? "nil" : typeof x === "object" || typeof x === "function" ? `<${typeof x}>` : String(x));
lua.global.set("print", (...a) => console.log(a.map(show).join("\t")));
lua.global.set("__nanoTime", () => performance.now());
lua.global.set("__bios", readFileSync(join(root, "cobalt", "ccbios.lua"), "utf8"));
lua.global.set("__bundle", readFileSync(bundle, "utf8"));
lua.global.set("__events", existsSync(events) ? readFileSync(events, "utf8") : "return nil");

const t0 = performance.now();
await lua.doString(`
  local driver = assert(load(__bios, "=ccbios"))()
  local program = assert(load(__bundle, "=bundle"))
  local events = assert(load(__events, "=events"))()
  driver(program, events)
`);
console.log(`[wasmoon] ran in ${(performance.now() - t0).toFixed(0)}ms (wall)`);
lua.global.close();
