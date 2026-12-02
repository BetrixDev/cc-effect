// Run bundle.lua in wasmoon (Lua 5.4 in WASM). Approximates CC's Cobalt (Lua 5.2 + bit32).
import { LuaFactory } from "wasmoon"
import fs from "node:fs"

const lua = await new LuaFactory().createEngine({ traceAllocations: false })
lua.global.set("print", (...a) => console.log(...a.map((x) => (x === undefined ? "nil" : typeof x === "object" ? "<table>" : String(x)))))
const src = fs.readFileSync(process.argv[2], "utf8")
const t0 = performance.now()
try {
  await lua.doString(`local ok, err = xpcall(function() ${"\n"}${src}${"\n"}end, debug.traceback) if not ok then print("LUA ERROR: " .. tostring(err)) end`)
} catch (e) {
  console.log("HOST ERROR:", e.message)
}
console.log(`[run] ${(performance.now() - t0).toFixed(0)}ms`)
lua.global.close()
