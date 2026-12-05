// Tree-shaking bundler: follow require("x.y") from main.lua, emit one file with lazy package.preload entries.
const fs = require("fs"), path = require("path");
const work = path.join(__dirname, "..", ".work"), lua = path.join(__dirname, "..", "lua");
const out = path.join(work, "out"), seen = new Map(), order = [];
const LUALIB_LOCAL = /^local (__TS__[A-Za-z0-9_]+|Error|RangeError|ReferenceError|SyntaxError|TypeError|URIError|Map|Set|WeakMap|WeakSet|Symbol|Promise) = ____lualib\.[A-Za-z0-9_]+\r?\n/gm;
const post = (src) =>
  src
    // Keep the real vararg count (trailing undefined args) and give untyped `.length` reads a value.
    .replaceAll("local __arguments = {...}", 'local __arguments = {...}; __arguments.length = select("#", ...)')
    // Cobalt counts enclosing functions' locals toward its 200 limit: use lualib helpers as globals.
    .replace(LUALIB_LOCAL, "");
const walk = (mod) => {
  if (seen.has(mod)) return;
  const file = path.join(out, mod.replaceAll(".", "/") + ".lua");
  const raw = fs.readFileSync(file, "utf8");
  const src = mod === "lualib_bundle" ? raw : post(raw);
  seen.set(mod, src); order.push(mod);
  for (const m of src.matchAll(/require\("([^"]+)"\)/g)) walk(m[1]);
};
walk(process.argv[2] ?? "main");
const read = (f) => fs.readFileSync(path.join(lua, f), "utf8") + "\n";
let s = read("prelude.lua");
s += `-- Lazy modules: require() returns a proxy; the body runs on first field access.
local __loaded = {}
function __lazy(name, body)
  package.preload[name] = function()
    local function get() local m = __loaded[name]; if m == nil then m = body(); __loaded[name] = m end; return m end
    return setmetatable({}, { __index = function(_, k) return get()[k] end, __newindex = function(_, k, v) get()[k] = v end, __pairs = function() return next, get(), nil end })
  end
end
__P.loadedCount = function() local n = 0; for _ in pairs(__loaded) do n = n + 1 end; return n end
`;
for (const m of order.filter((m) => m !== "main")) {
  const body = `function(...)\n${seen.get(m)}\nend`;
  s += m === "lualib_bundle" ? `package.preload[${JSON.stringify(m)}] = ${body}\n` : `__lazy(${JSON.stringify(m)}, ${body})\n`;
}
s += read("postlualib.lua");
s += read("regex.lua");
s += 'do local l = require("lualib_bundle"); for k, v in pairs(l) do if type(k) == "string" and k:find("^__TS__") then _G[k] = v end end end\n';
s += `;(function(...)\n${seen.get(order[0])}\nend)()\n__P.runLoop()\nprint("[modules] initialized " .. __P.loadedCount() .. " of ${order.length - 2}")\n`;
fs.writeFileSync(path.join(work, "bundle.lua"), s);
console.log(`[bundle] ${order.length} modules, ${(s.length / 1024).toFixed(0)} KB -> .work/bundle.lua`);
