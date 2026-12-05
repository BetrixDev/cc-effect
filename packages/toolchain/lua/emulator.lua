-- A small stand-in for CC: Tweaked's bios and event queue, for running programs off-game.
-- Returns a driver: driver(programFn, injectedEvents?) runs the program as a coroutine the way CC
-- does: os.pullEventRaw yields to the driver, which resumes it with the next event.
--
-- Time is real compute time plus jumps: while the program waits, the clock jumps to the next timer
-- or injected event, so programs that sleep for minutes finish instantly. Timers fire on 50 ms
-- ticks, as in game. injectedEvents = { { at = ms, "name", args... }, ... } (ms since start).
-- The driver reports the longest time the program ran without yielding (CC kills a computer that
-- runs ~7 s without yielding).

local realNow = __nanoTime -- ms, provided by the host (Java/JS)
local TICK = 50

-- package / require (CC: from bios.lua) -------------------------------------------------------------
package = { preload = {}, loaded = {} }
function require(name)
  local m = package.loaded[name]; if m ~= nil then return m end
  local loader = package.preload[name]; if not loader then error("module '" .. name .. "' not found", 2) end
  m = loader(name); if m == nil then m = true end
  package.loaded[name] = m; return m
end

function printError(...) print("[stderr]", ...) end

-- bit32 via arithmetic (CC ships bit32; bare Cobalt doesn't) ------------------------------------------
if not bit32 then
  local function u32(x) return math.floor(x) % 4294967296 end
  local function op(a, b, f)
    a, b = u32(a), u32(b); local r, bit = 0, 1
    for _ = 1, 32 do local x, y = a % 2, b % 2; if f(x, y) then r = r + bit end; a, b, bit = (a - x) / 2, (b - y) / 2, bit * 2 end
    return r
  end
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

-- Clock and event queue ------------------------------------------------------------------------------
local EPOCH_BASE = 1798761600000 -- 2027-01-01T00:00:00Z, fixed so runs are reproducible
local realStart, skipped = realNow(), 0
local function now() return realNow() - realStart + skipped end -- ms since start

local queue, timers, nextTimerId = {}, {}, 0
local function push(ev) queue[#queue + 1] = ev end

local function days2civil(z)
  z = z + 719468; local era = math.floor(z / 146097); local doe = z - era * 146097
  local yoe = math.floor((doe - math.floor(doe / 1460) + math.floor(doe / 36524) - math.floor(doe / 146096)) / 365)
  local y = yoe + era * 400; local doy = doe - (365 * yoe + math.floor(yoe / 4) - math.floor(yoe / 100))
  local mp = math.floor((5 * doy + 2) / 153); local d = doy - math.floor((153 * mp + 2) / 5) + 1
  local m = mp < 10 and mp + 3 or mp - 9; if m <= 2 then y = y + 1 end
  return y, m, d
end

os = {
  getenv = function() return nil end,
  clock = function() return now() / 1000 end,
  epoch = function() return math.floor(EPOCH_BASE + now()) end,
  startTimer = function(seconds)
    nextTimerId = nextTimerId + 1
    local due = math.ceil((now() + math.max(0, seconds) * 1000) / TICK) * TICK
    if due <= now() then due = due + TICK end
    timers[nextTimerId] = due
    return nextTimerId
  end,
  cancelTimer = function(id) timers[id] = nil end,
  queueEvent = function(...) push(table.pack(...)) end,
  pullEventRaw = function(filter) return coroutine.yield(filter) end,
  pullEvent = function(filter)
    local ev = table.pack(coroutine.yield(filter))
    if ev[1] == "terminate" then error("Terminated", 0) end
    return table.unpack(ev, 1, ev.n)
  end,
  date = function(fmt, t)
    t = t or os.epoch() / 1000; local days = math.floor(t / 86400); local secs = t - days * 86400
    local y, m, d = days2civil(days)
    local tt = { year = y, month = m, day = d, hour = math.floor(secs / 3600), min = math.floor(secs / 60) % 60, sec = math.floor(secs % 60), wday = (days + 4) % 7 + 1 }
    if fmt:find("%*t") then return tt end
    local fields = { Y = ("%04d"):format(y), m = ("%02d"):format(m), d = ("%02d"):format(d), H = ("%02d"):format(tt.hour), M = ("%02d"):format(tt.min), S = ("%02d"):format(tt.sec) }
    return (fmt:gsub("^!", ""):gsub("%%(%a)", function(c) return fields[c] or c end))
  end,
}

-- Screens: term, colours and a monitor on "top" --------------------------------------------------
colours = {}
local colourNames = { "white", "orange", "magenta", "lightBlue", "yellow", "lime", "pink", "grey",
  "lightGrey", "cyan", "purple", "blue", "brown", "green", "red", "black" }
local ansi = { 97, 33, 35, 94, 93, 92, 95, 90, 37, 36, 35, 34, 33, 32, 31, 30 }
local ansiOf = {}
for i, name in ipairs(colourNames) do colours[name] = 2 ^ (i - 1); ansiOf[2 ^ (i - 1)] = ansi[i] end
colors = colours

local screens = {}
local function makeScreen(name, w, h)
  local s = { cells = {}, x = 1, y = 1, fg = colours.white, bg = colours.black, w = w, h = h }
  local function blankRow() local row = {}; for i = 1, s.w do row[i] = { " ", colours.white } end; return row end
  local function reset() for y = 1, s.h do s.cells[y] = blankRow() end end
  reset()
  local r = {}
  function r.write(text)
    text = tostring(text)
    for i = 1, #text do
      if s.y >= 1 and s.y <= s.h and s.x >= 1 and s.x <= s.w then s.cells[s.y][s.x] = { text:sub(i, i), s.fg } end
      s.x = s.x + 1
    end
  end
  function r.blit(text) r.write(text) end
  function r.clear() reset() end
  function r.clearLine() if s.cells[s.y] then s.cells[s.y] = blankRow() end end
  function r.getCursorPos() return s.x, s.y end
  function r.setCursorPos(x, y) s.x, s.y = math.floor(x), math.floor(y) end
  function r.getSize() return s.w, s.h end
  function r.scroll(n) for _ = 1, n do table.remove(s.cells, 1); s.cells[s.h] = blankRow() end end
  function r.getTextColour() return s.fg end
  function r.setTextColour(c) s.fg = c end
  function r.getBackgroundColour() return s.bg end
  function r.setBackgroundColour(c) s.bg = c end
  function r.isColour() return true end
  function r.setTextScale(scale) s.scale = scale; s.w, s.h = math.floor(w / scale), math.floor(h / scale); reset() end
  function r.getTextScale() return s.scale or 1 end
  r.getTextColor, r.setTextColor, r.isColor = r.getTextColour, r.setTextColour, r.isColour
  screens[#screens + 1] = { name = name, s = s }
  return r
end

local native = makeScreen("computer", 51, 19)
term = setmetatable({ current = function() return native end, native = function() return native end }, { __index = native })
local attachedPeripherals = { top = { type = "monitor", object = makeScreen("monitor on top", 39, 12) } }
peripheral = {
  find = function(t) for _, p in pairs(attachedPeripherals) do if p.type == t then return p.object end end end,
  getNames = function() local r = {}; for n in pairs(attachedPeripherals) do r[#r + 1] = n end; return r end,
  getType = function(n) return attachedPeripherals[n] and attachedPeripherals[n].type end,
  hasType = function(n, t) local p = attachedPeripherals[n]; if p then return p.type == t end end,
  isPresent = function(n) return attachedPeripherals[n] ~= nil end,
  getMethods = function(n)
    local p = attachedPeripherals[n]; if not p then return nil end
    local r = {}; for k in pairs(p.object) do r[#r + 1] = k end; return r
  end,
  call = function(n, method, ...)
    local p = attachedPeripherals[n]; if not p then return nil end
    local fn = p.object[method]; if not fn then error("No such method " .. method, 2) end
    return fn(...)
  end,
  wrap = function(n) return attachedPeripherals[n] and attachedPeripherals[n].object end,
}

local function dumpScreens()
  for _, screen in ipairs(screens) do
    local s, used = screen.s, 0
    for y = 1, s.h do for x = 1, s.w do if s.cells[y][x][1] ~= " " then used = y end end end
    if used > 0 then
      print(("+-- %s (%dx%d) %s+"):format(screen.name, s.w, s.h, ("-"):rep(math.max(0, s.w - #screen.name - 12))))
      for y = 1, used do
        local line, fg = {}, nil
        for x = 1, s.w do
          local c = s.cells[y][x]
          if c[2] ~= fg then fg = c[2]; line[#line + 1] = ("\27[%dm"):format(ansiOf[fg] or 0) end
          line[#line + 1] = c[1]
        end
        print("|" .. table.concat(line) .. "\27[0m|")
      end
      print("+" .. ("-"):rep(s.w) .. "+")
    end
  end
end

-- Driver ---------------------------------------------------------------------------------------------
return function(program, injected)
  injected = injected or {}
  table.sort(injected, function(a, b) return a.at < b.at end)
  local co = coroutine.create(program)
  local filter, longest, resumes = nil, 0, 0

  local function resume(...)
    local t0 = realNow()
    local result = table.pack(coroutine.resume(co, ...))
    longest = math.max(longest, realNow() - t0); resumes = resumes + 1
    if not result[1] then print("[ccemu] program error: " .. tostring(result[2])); return false end
    filter = result[2]
    return coroutine.status(co) ~= "dead"
  end

  -- Moves everything that is due into the queue, in time order.
  local function collectDue()
    local due = {}
    for id, at in pairs(timers) do if at <= now() then due[#due + 1] = { at = at, ev = table.pack("timer", id) }; timers[id] = nil end end
    while injected[1] and injected[1].at <= now() do local e = table.remove(injected, 1); due[#due + 1] = { at = e.at, ev = table.pack(table.unpack(e)) } end
    table.sort(due, function(a, b) return a.at < b.at end)
    for _, d in ipairs(due) do push(d.ev) end
  end

  local running = resume()
  while running do
    collectDue()
    if #queue == 0 then
      local nextAt
      for _, at in pairs(timers) do if not nextAt or at < nextAt then nextAt = at end end
      if injected[1] and (not nextAt or injected[1].at < nextAt) then nextAt = injected[1].at end
      if not nextAt then print(("[ccemu] program is waiting for an event that will never come (t=%dms)"):format(math.floor(now()))); break end
      skipped = skipped + math.max(0, nextAt - now())
      collectDue()
    end
    local ev = table.remove(queue, 1)
    if filter == nil or ev[1] == filter or ev[1] == "terminate" then running = resume(table.unpack(ev, 1, ev.n)) end
  end
  dumpScreens()
  print(("[ccemu] finished at t=%dms after %d resumes; longest run without yielding: %dms"):format(math.floor(now()), resumes, math.floor(longest)))
end
