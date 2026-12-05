-- Shims for JS features TSTL doesn't lower, and the event loop on CC's event queue.
-- globalThis is the program's environment: CC runs a program in its own table that falls back to _G,
-- so globals the runtime defines (RegExp, Map, ...) must be read and written there, not in _G.
_G = _ENV
if not bit32 then -- wasmoon is Lua 5.4; CC (Cobalt) has bit32 natively
  bit32 = load([[return {
    band=function(a,b) return (math.tointeger(a)&0xffffffff)&(math.tointeger(b)&0xffffffff) end,
    bor=function(a,b) return (math.tointeger(a)&0xffffffff)|(math.tointeger(b)&0xffffffff) end,
    bxor=function(a,b) return (math.tointeger(a)&0xffffffff)~(math.tointeger(b)&0xffffffff) end,
    bnot=function(a) return (~math.tointeger(a))&0xffffffff end,
    lshift=function(a,n) return (math.tointeger(a)<<n)&0xffffffff end,
    rshift=function(a,n) return (math.tointeger(a)&0xffffffff)>>n end,
    arshift=function(a,n) a=math.tointeger(a)&0xffffffff; if a>=0x80000000 then a=a-0x100000000 end; return (a>>n|((a<0) and ~(-1>>n) or 0))&0xffffffff end,
  }]])()
  unpack = table.unpack
end
local function toint32(x) x = math.floor(x) % 4294967296; if x >= 2147483648 then x = x - 4294967296 end; return x end

__P = {}
function __P.Object_create(_, proto, props)
  local o = {}
  if proto ~= nil then setmetatable(o, __P.asProto(proto)) end
  -- Descriptors too: effect's Context overlays override Proto's `mapUnsafe` getter this way.
  if props ~= nil then __P.Object_defineProperties(nil, o, props) end
  return o
end
function __P.Object_getPrototypeOf(_, o)
  if type(o) == "function" then return __P.fnProto(o) end
  local mt = getmetatable(o); return mt
end
function __P.Object_setPrototypeOf(_, o, proto)
  if type(o) == "function" then
    if proto ~= nil then __P.asProto(proto) end
    __P.setFnProto(o, proto); return o
  end
  if type(o) ~= "table" then return o end
  if proto ~= nil then __P.asProto(proto) end
  setmetatable(o, proto); return o
end
function __P.Object_hasOwn(_, o, k)
  if type(o) == "function" then return __P.fnHasOwn(o, k) end
  return rawget(o, k) ~= nil
end
function __P.Object_is(_, a, b) if a ~= a and b ~= b then return true end; return rawequal(a, b) end
function __P.Object_freeze(_, o) return o end
function __P.Object_isExtensible(_, o) return true end
function __P.Object_defineProperties(_, o, props) for k, d in pairs(props) do __P.defineProperty(nil, o, k, d) end return o end
function __P.Object_getOwnPropertyNames(_, o) local r = {} for k in pairs(o) do if type(k) == "string" then r[#r+1] = k end end return r end
function __P.Object_getOwnPropertySymbols(_, o) local r = {} for k in pairs(o) do if type(k) == "table" then r[#r+1] = k end end return r end
function __P.Math_imul(_, a, b)
  a, b = toint32(a), toint32(b)
  local lo = (a % 65536) * b
  local hi = (math.floor(a / 65536) % 65536) * (b % 65536) * 65536
  return toint32(lo + hi)
end
function __P.Math_clz32(_, x) x = math.floor(x) % 4294967296; if x == 0 then return 32 end; local n = 0; while x < 2147483648 do x = x * 2; n = n + 1 end; return n end
function __P.Number_isSafeInteger(_, n) return type(n) == "number" and n == math.floor(n) and math.abs(n) <= 9007199254740991 end
function __P.newArray(_, n) return {} end
function __P.RegExp(_, src, flags)
  -- Lazy: only fails if a regex is actually exercised, so we learn which code paths need one.
  local fail = function() error("RegExp not implemented: /" .. src .. "/" .. flags, 2) end
  return setmetatable({ source = src, flags = flags, __regex = true }, { __index = function() return fail end })
end

-- BigInt: fake with doubles (loses precision above 2^53 -- nanosecond epoch timestamps do).
BigInt = function(_, x) return math.floor(tonumber(x)) end

-- Event loop on CC's event queue (as Node's sits on libuv). It runs after the main chunk and
-- returns when no timers or immediates are left (Runtime.makeRunMain keeps an interval alive
-- while the main fiber runs).
--   setTimeout/setInterval -> os.startTimer; handles are stable tables (CC timer ids change).
--   setImmediate           -> run queue, drained in SLICE_MS slices; between slices the loop
--                             yields to CC (os.queueEvent + os.pullEventRaw), so a busy program
--                             never hits "Too long without yielding" and events keep flowing.
--   other events           -> listeners on __cc (an EventTarget: Stream.fromEventListener works).
--                             An unhandled "terminate" ends the program, as os.pullEvent would.
--   __cc:run(fn, ok, fail) -> runs fn in its own coroutine, so CC calls that yield inside it
--                             (main-thread peripheral methods, sleep, http) wait for their events
--                             without stopping the loop. Like CC's parallel API, the coroutine is
--                             resumed with every event matching what it yielded for (and with
--                             "terminate"), after the event's listeners ran. ok gets fn's first
--                             return value, fail its error. Returns a function that abandons the
--                             job: fn never resumes and neither callback is called.
do
  local SLICE_MS, YIELD_EVENT = 50, "cc_effect_yield"
  local byTimerId, live = {}, 0
  local queue, qhead, qtail = {}, 1, 0
  local jobs = {}
  local listeners = {}
  local function now() return os.epoch("utc") end

  Date = { now = function() return now() end }
  performance = { now = function() return now() end }

  local function arm(t) t.id = os.startTimer(math.max(0, t.ms) / 1000); byTimerId[t.id] = t end
  local function newTimer(fn, ms, every)
    local t = { fn = fn, ms = ms or 0, every = every }
    live = live + 1; arm(t); return t
  end
  function setTimeout(_, fn, ms) return newTimer(fn, ms, false) end
  function setInterval(_, fn, ms) return newTimer(fn, ms, true) end
  function clearTimeout(_, t)
    if type(t) ~= "table" or t.done then return end
    t.done = true; live = live - 1
    if t.id then byTimerId[t.id] = nil; os.cancelTimer(t.id) end
  end
  clearInterval = clearTimeout

  function setImmediate(_, fn) local task = { fn = fn }; qtail = qtail + 1; queue[qtail] = task; return task end
  function clearImmediate(_, task) if type(task) == "table" then task.cancelled = true end end

  __cc = {}
  function __cc:addEventListener(name, fn)
    local list = listeners[name] or {}; listeners[name] = list; list[#list + 1] = fn
  end
  function __cc:removeEventListener(name, fn)
    local list = listeners[name]; if not list then return end
    for i = #list, 1, -1 do if list[i] == fn then table.remove(list, i); return end end
  end

  local function stop(job)
    job.finished = true
    for i = #jobs, 1, -1 do
      if jobs[i] == job then table.remove(jobs, i); live = live - 1; return end
    end
  end
  local function step(job, ...)
    local ok, result = coroutine.resume(job.co, ...)
    if coroutine.status(job.co) == "dead" then
      stop(job)
      if ok then job.ok(nil, result) else job.fail(nil, result) end
    elseif ok then
      job.filter = result
    end
  end
  function __cc:run(fn, ok, fail)
    local job = { co = coroutine.create(fn), ok = ok, fail = fail }
    step(job)
    if not job.finished then jobs[#jobs + 1] = job; live = live + 1 end
    return function() if not job.finished then stop(job) end end
  end
  local function resumeJobs(ev)
    if #jobs == 0 then return end
    for _, job in ipairs({ table.unpack(jobs) }) do
      if not job.finished and (job.filter == nil or job.filter == ev[1] or ev[1] == "terminate") then
        step(job, table.unpack(ev, 1, ev.n))
      end
    end
  end

  local function fire(t)
    byTimerId[t.id] = nil
    if t.every then arm(t) else t.done = true; live = live - 1 end
    t.fn(nil)
  end
  local function dispatch(ev)
    local list = listeners[ev[1]]
    if not list or #list == 0 then
      if ev[1] == "terminate" then error("Terminated", 0) end
      return
    end
    local event = { table.unpack(ev, 1, ev.n) }
    for _, fn in ipairs({ table.unpack(list) }) do fn(nil, event) end
  end
  local function drain()
    local start = now()
    while qhead <= qtail do
      local task = queue[qhead]; queue[qhead] = nil; qhead = qhead + 1
      if not task.cancelled then task.fn(nil) end
      if now() - start >= SLICE_MS then return end
    end
  end

  function __P.runLoop()
    local yieldQueued = false
    while true do
      drain()
      local busy = qhead <= qtail
      if not busy and live == 0 then return end
      if busy and not yieldQueued then os.queueEvent(YIELD_EVENT); yieldQueued = true end
      local ev = table.pack(os.pullEventRaw())
      if ev[1] == YIELD_EVENT then yieldQueued = false
      elseif ev[1] == "timer" and byTimerId[ev[2]] then fire(byTimerId[ev[2]])
      else dispatch(ev) end
      resumeJobs(ev)
    end
  end
end

-- Minimal TSTL-shaped classes so `new X` / `instanceof X` work.
local function class(name, ctor)
  local C = { name = name }; C.__index = C
  C.prototype = { constructor = C }; C.prototype.__index = C.prototype
  C.prototype.____constructor = ctor or function() end
  return C
end
ArrayBuffer = class("ArrayBuffer", function(self, n) self.byteLength = n; self.bytes = {} end)
-- (typed arrays defined in postlualib.lua)
-- DataView: only float64 <-> int32 halves (used by Hash.number). Big-endian like JS default.
DataView = class("DataView", function(self, buf) self.buf = buf end)
function DataView.prototype.setFloat64(self, _, x)
  local hi, lo
  if x ~= x then hi, lo = 0x7FF80000, 0
  elseif x == 0 then hi, lo = (1 / x < 0) and 0x80000000 or 0, 0
  elseif x == math.huge or x == -math.huge then hi, lo = (x < 0 and 0x80000000 or 0) + 0x7FF00000, 0
  else
    local sign = x < 0 and 0x80000000 or 0; x = math.abs(x)
    local m, e = math.frexp(x) -- x = m * 2^e, 0.5 <= m < 1
    e = e + 1022
    if e <= 0 then m = m * 2 ^ (e - 1); e = 0 else m = m * 2 - 1 end -- subnormal / normal
    local frac = m * 2 ^ 52
    hi = sign + e * 0x100000 + math.floor(frac / 2 ^ 32)
    lo = math.floor(frac % 2 ^ 32)
  end
  self.hi, self.lo = hi, lo
end
function DataView.prototype.getInt32(self, off)
  local v = off == 0 and self.hi or self.lo
  if v >= 2 ^ 31 then v = v - 2 ^ 32 end
  return v
end

-- JS truthiness: 0, "", NaN are falsy in JS but truthy in Lua.
local function truthy(x) return x ~= nil and x ~= false and x ~= 0 and x ~= "" and x == x end
function __P.truthy(_, x) return truthy(x) end
function __P.orElse(_, a, f) if truthy(a) then return a end return f(nil) end
function __P.andThen(_, a, f) if not truthy(a) then return a end return f(nil) end
function __P.defineProperty(_, o, k, d) return require("lualib_bundle").__TS__ObjectDefineProperty(o, k, d) end

-- F.prototype = P for constructor functions turned into TSTL classes.
function __P.setClassProto(_, C, P)
  local ctor = C.prototype.____constructor
  if rawget(P, "____constructor") ~= nil and rawget(P, "____constructor") ~= ctor then
    -- P shared with another constructor: chain instead of mutating.
    local wrapper = setmetatable({ ____constructor = ctor, constructor = C }, { __index = P })
    wrapper.__index = wrapper
    C.prototype = wrapper
  else
    rawset(P, "____constructor", ctor)
    __P.asProto(P)
    if rawget(P, "constructor") == nil then rawset(P, "constructor", C) end
    C.prototype = P
  end
  return P
end

-- Function properties. Lua functions have no fields: arity comes from debug.getinfo (minus TSTL's self).
local fnProps = setmetatable({}, { __mode = "k" })
function __P.fnProp(_, fn, k)
  if type(fn) ~= "function" then return fn[k] end
  local p = fnProps[fn]; if p and p[k] ~= nil then return p[k] end
  if k == "length" then local info = debug.getinfo(fn, "u"); return math.max(0, (info.nparams or 1) - 1) end
  if k == "name" then return "" end
end
function __P.setFnProp(fn, k, v) fnProps[fn] = fnProps[fn] or {}; fnProps[fn][k] = v end
function __P.argAt(_, args, i) return args[i + 1] end
function __P.Array_slice(_, a, s, e)
  local n = a.n or #a; s = s or 0; e = e or n
  if s < 0 then s = math.max(n + s, 0) end; if e < 0 then e = math.max(n + e, 0) end; if e > n then e = n end
  local r = {}; for i = s + 1, e do r[i - s] = a[i] end; return r
end
local function argsOf(t) if t == nil then return end; return table.unpack(t, 1, t.length or #t) end
function __P.fn_call(_, fn, this, ...) if type(fn) == "function" then return fn(this, ...) end return fn:call(this, ...) end
function __P.fn_apply(_, fn, this, args) if type(fn) == "function" then return fn(this, argsOf(args)) end return fn:apply(this, args) end
function __P.fn_bind(_, fn, this, ...)
  if type(fn) ~= "function" then return fn:bind(this, ...) end
  local bound = table.pack(...)
  return function(_, ...) local all = { table.unpack(bound, 1, bound.n) }; local rest = table.pack(...); for i = 1, rest.n do all[bound.n + i] = rest[i] end; return fn(this, table.unpack(all, 1, bound.n + rest.n)) end
end

-- JS-like functions: every Lua function gets a metatable (one per VM; a CC computer owns its VM).
do
  local methods = {
    call = function(fn, this, ...) return fn(this, ...) end,
    apply = function(fn, this, args) return fn(this, argsOf(args)) end,
    bind = function(fn, this, ...) return __P.fn_bind(nil, fn, this, ...) end,
  }
  -- A function's prototype (Object.setPrototypeOf(fn, P), as effect/ui does for components);
  -- Function.prototype when none was set.
  local fnProtos = setmetatable({}, { __mode = "k" })
  Function = { prototype = methods }
  function __P.setFnProto(fn, proto) fnProtos[fn] = proto end
  function __P.fnHasOwn(fn, k) local p = fnProps[fn]; return p ~= nil and p[k] ~= nil end
  function __P.fnProto(fn) return fnProtos[fn] or methods end
  debug.setmetatable(print, {
    __index = function(fn, k)
      local p = fnProps[fn]; if p and p[k] ~= nil then return p[k] end
      local proto = fnProtos[fn]
      if proto ~= nil then local v = proto[k]; if v ~= nil then return v end end
      if methods[k] then return methods[k] end
      if k == "length" or k == "name" then return __P.fnProp(nil, fn, k) end
    end,
    __newindex = function(fn, k, v) __P.setFnProp(fn, k, v) end,
    __pairs = function(fn) return next, fnProps[fn] or {}, nil end,
  })
end
