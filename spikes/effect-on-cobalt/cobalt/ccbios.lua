-- Stand-in for what CC: Tweaked's bios.lua/Java APIs give programs: package/require, os, bit32.
package = { preload = {}, loaded = {} }
function require(name)
  local m = package.loaded[name]; if m ~= nil then return m end
  local loader = package.preload[name]; if not loader then error("module '" .. name .. "' not found", 2) end
  m = loader(name); if m == nil then m = true end
  package.loaded[name] = m; return m
end
local function days2civil(z) z = z + 719468; local era = math.floor(z / 146097); local doe = z - era * 146097
  local yoe = math.floor((doe - math.floor(doe / 1460) + math.floor(doe / 36524) - math.floor(doe / 146096)) / 365)
  local y = yoe + era * 400; local doy = doe - (365 * yoe + math.floor(yoe / 4) - math.floor(yoe / 100))
  local mp = math.floor((5 * doy + 2) / 153); local d = doy - math.floor((153 * mp + 2) / 5) + 1
  local m = mp < 10 and mp + 3 or mp - 9; if m <= 2 then y = y + 1 end; return y, m, d end
os = {
  getenv = function() return nil end,
  clock = function() return __nanoTime() / 1000 end,
  epoch = function() return math.floor(__nanoTime()) end,
  date = function(fmt, t)
    t = t or 0; local days = math.floor(t / 86400); local secs = t - days * 86400
    local y, m, d = days2civil(days)
    local tt = { year = y, month = m, day = d, hour = math.floor(secs / 3600), min = math.floor(secs / 60) % 60, sec = secs % 60, wday = (days + 4) % 7 + 1 }
    if fmt:find("%*t") then return tt end
    return (fmt:gsub("^!", ""):gsub("%%(%a)", function(c)
      return ({ Y = string.format("%04d", y), m = string.format("%02d", m), d = string.format("%02d", d), H = string.format("%02d", tt.hour), M = string.format("%02d", tt.min), S = string.format("%02d", tt.sec) })[c] or c end))
  end,
}
do -- bit32 via arithmetic (CC: Tweaked ships a bit32 library; Cobalt alone doesn't).
  local function u32(x) return math.floor(x) % 4294967296 end
  local function op(a, b, f) a, b = u32(a), u32(b); local r, bit = 0, 1
    for _ = 1, 32 do local x, y = a % 2, b % 2; if f(x, y) then r = r + bit end; a, b, bit = (a - x) / 2, (b - y) / 2, bit * 2 end; return r end
  bit32 = {
    band = function(a, b, ...) local r = op(a, b, function(x, y) return x == 1 and y == 1 end); if ... then return bit32.band(r, ...) end; return r end,
    bor = function(a, b, ...) local r = op(a, b, function(x, y) return x == 1 or y == 1 end); if ... then return bit32.bor(r, ...) end; return r end,
    bxor = function(a, b, ...) local r = op(a, b, function(x, y) return x ~= y end); if ... then return bit32.bxor(r, ...) end; return r end,
    bnot = function(a) return 4294967295 - u32(a) end,
    lshift = function(a, n) return u32(u32(a) * 2 ^ n) end,
    rshift = function(a, n) return math.floor(u32(a) / 2 ^ n) end,
    arshift = function(a, n) a = u32(a); local r = math.floor(a / 2 ^ n); if a >= 2147483648 then r = r + u32(4294967296 - 2 ^ (32 - n)) end; return u32(r) end,
  }
end
