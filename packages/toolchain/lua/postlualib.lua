do
  local l = require("lualib_bundle")
  for k, v in pairs(l) do if type(k) == "string" and not k:find("^__TS__") and _G[k] == nil then _G[k] = v end end
  -- `Object` as a value (TSTL only rewrites direct calls). Functions take a leading self, like TSTL-compiled ones.
  local function adapt(fn) return function(_, ...) return fn(...) end end
  Object = {
    keys = adapt(l.__TS__ObjectKeys), values = adapt(l.__TS__ObjectValues), entries = adapt(l.__TS__ObjectEntries),
    fromEntries = adapt(l.__TS__ObjectFromEntries), assign = adapt(l.__TS__ObjectAssign),
    defineProperty = adapt(l.__TS__ObjectDefineProperty),
    getOwnPropertyDescriptor = adapt(l.__TS__ObjectGetOwnPropertyDescriptor),
    prototype = {
      hasOwnProperty = function(self, k) return rawget(self, k) ~= nil end,
      toString = function(self) return "[object Object]" end,
    },
  }
  for k, v in pairs(__P) do local name = k:match("^Object_(.+)$"); if name then Object[name] = v end end
end
do
  local l = require("lualib_bundle")
  local function adapt(fn) return function(_, ...) return fn(...) end end
  Array = Array or {
    isArray = adapt(l.__TS__ArrayIsArray), from = adapt(l.__TS__ArrayFrom),
    of = function(_, ...) return { ... } end, prototype = {},
  }
  Number = Number or {
    isInteger = adapt(l.__TS__NumberIsInteger), isFinite = adapt(l.__TS__NumberIsFinite), isNaN = adapt(l.__TS__NumberIsNaN),
    isSafeInteger = __P.Number_isSafeInteger,
    MAX_SAFE_INTEGER = 9007199254740991, MIN_SAFE_INTEGER = -9007199254740991,
    POSITIVE_INFINITY = math.huge, NEGATIVE_INFINITY = -math.huge, NaN = 0 / 0, EPSILON = 2 ^ -52,
    prototype = {},
  }
  String = String or { prototype = {} }
  Boolean = Boolean or { prototype = {} }
  -- As values, callable (TSTL lowers only direct calls): `SchemaGetter.Number()` is
  -- `transform(globalThis.Number)`, and `globalThis.String(x)` compiles to `_G:String(x)`. TSTL
  -- passes a leading self, so __call gets (table, self, value).
  local function callable(t, convert)
    if getmetatable(t) == nil then setmetatable(t, { __call = function(_, _, v) return convert(v) end }) end
  end
  callable(Number, l.__TS__Number)
  callable(String, tostring)
  callable(Boolean, function(v) return not (v == nil or v == false or v == 0 or v == "" or v ~= v) end)
  console = console or {
    log = function(_, ...) print(...) end, info = function(_, ...) print(...) end,
    warn = function(_, ...) print("WARN", ...) end, error = function(_, ...) print("ERROR", ...) end,
    debug = function(_, ...) print("DEBUG", ...) end, trace = function(_, ...) print("TRACE", ...) end,
  }
end
-- TextEncoder/TextDecoder: Lua strings are already UTF-8 bytes.
do
  local l = require("lualib_bundle")
  TextEncoder = l.__TS__Class(); TextEncoder.name = "TextEncoder"; function TextEncoder.prototype.____constructor() end
  function TextEncoder.prototype.encode(self, s) s = s or ""; local o = l.__TS__New(Uint8Array, #s); for i = 1, #s do o[i - 1] = s:byte(i) end; return o end
  TextDecoder = l.__TS__Class(); TextDecoder.name = "TextDecoder"; function TextDecoder.prototype.____constructor() end
  function TextDecoder.prototype.decode(self, b) if b == nil then return "" end; local t = {}; for i = 0, b.length - 1 do t[#t + 1] = string.char(b[i]) end; return table.concat(t) end
end
do -- defineProperty on a function: record value-descriptors in the side table, ignore the rest.
  local l = require("lualib_bundle"); local orig = l.__TS__ObjectDefineProperty
  l.__TS__ObjectDefineProperty = function(target, key, desc)
    if type(target) == "function" then if desc.value ~= nil then __P.setFnProp(target, key, desc.value) end; return target end
    return orig(target, key, desc)
  end
end
do -- Object.assign from a function (effect/ui builders are functions with fields): copy its fields too.
  local l = require("lualib_bundle")
  l.__TS__ObjectAssign = function(target, ...)
    for i = 1, select("#", ...) do
      local source = select(i, ...)
      local kind = type(source)
      if kind == "table" or kind == "function" then
        for key, value in pairs(source) do target[key] = value end
      end
    end
    return target
  end
end
do -- Prototype objects: use TSTL's descriptor-aware __index (passes the instance as `this` to getters).
  local l = require("lualib_bundle")
  local probe = {}; l.__TS__ObjectDefineProperty(probe, "x", { get = function() return 1 end })
  local descriptorIndex = getmetatable(probe).__index
  function __P.asProto(P)
    if getmetatable(P) ~= nil then rawset(P, "__index", descriptorIndex)
    elseif rawget(P, "__index") == nil then rawset(P, "__index", P) end
    return P
  end
end
do
  local l = require("lualib_bundle")
  AbortController = l.__TS__Class(); AbortController.name = "AbortController"
  function AbortController.prototype.____constructor(self)
    local listeners = {}
    self.signal = { aborted = false, reason = nil,
      addEventListener = function(sig, ev, fn) if ev == "abort" then listeners[#listeners + 1] = fn end end,
      removeEventListener = function(sig, ev, fn) for i, f in ipairs(listeners) do if f == fn then table.remove(listeners, i) break end end end }
    self.__listeners = listeners
  end
  function AbortController.prototype.abort(self, reason)
    if self.signal.aborted then return end
    self.signal.aborted = true; self.signal.reason = reason
    for _, fn in ipairs(self.__listeners) do fn(self.signal, { type = "abort" }) end
  end
end
do -- Date: ms timestamp, UTC only.
  local l = require("lualib_bundle"); local nowFn = Date.now
  Date = l.__TS__Class(); Date.name = "Date"
  function Date.prototype.____constructor(self, ms) self.__ms = ms or nowFn() end
  function Date.now() return nowFn() end
  function Date.prototype.getTime(self) return self.__ms end
  Date.prototype.valueOf = Date.prototype.getTime
  function Date.prototype.toISOString(self)
    local s = math.floor(self.__ms / 1000)
    return os.date("!%Y-%m-%dT%H:%M:%S", s) .. string.format(".%03dZ", math.floor(self.__ms % 1000))
  end
  Date.prototype.toJSON = Date.prototype.toISOString
  Date.prototype.toString = Date.prototype.toISOString
end
do -- Date getters (UTC; local time == UTC on a CC computer for our purposes).
  local P = Date.prototype
  local function parts(self) return os.date("!*t", math.floor(self.__ms / 1000)) end
  for _, pre in ipairs({ "get", "getUTC" }) do
    P[pre .. "FullYear"] = function(self) return parts(self).year end
    P[pre .. "Month"] = function(self) return parts(self).month - 1 end
    P[pre .. "Date"] = function(self) return parts(self).day end
    P[pre .. "Day"] = function(self) return parts(self).wday - 1 end
    P[pre .. "Hours"] = function(self) return parts(self).hour end
    P[pre .. "Minutes"] = function(self) return parts(self).min end
    P[pre .. "Seconds"] = function(self) return parts(self).sec end
    P[pre .. "Milliseconds"] = function(self) return math.floor(self.__ms % 1000) end
  end
  function P.setTime(self, ms) self.__ms = ms; return ms end
  function P.getTimezoneOffset() return 0 end
end

-- Typed arrays: 0-based tables with .length (TSTL indexes non-Array types raw).
-- Views over another array's buffer are COPIES, not shared memory. No wraparound/clamping.
do
  local l = require("lualib_bundle")
  local TA = l.__TS__Class(); TA.name = "TypedArray"
  local function fill(self, x, off, n)
    if type(x) == "number" then for i = 0, x - 1 do self[i] = 0 end; self.length = x
    elseif type(x) == "table" and x.__typed then off = off or 0; n = n or (x.length - off); for i = 0, n - 1 do self[i] = x[off + i] or 0 end; self.length = n
    elseif type(x) == "table" and rawget(x, "byteLength") then for i = 0, x.byteLength - 1 do self[i] = 0 end; self.length = x.byteLength
    elseif type(x) == "table" then local n2 = x.length or #x; local o = x.length and 0 or 1; for i = 0, n2 - 1 do self[i] = x[i + o] end; self.length = n2
    else self.length = 0 end
  end
  function TA.prototype.____constructor(self, x, off, n) fill(self, x, off, n) end
  TA.prototype.__typed = true
  for k, fn in pairs({ buffer = function(self) return self end, byteOffset = function() return 0 end, byteLength = function(self) return self.length end }) do
    l.__TS__SetDescriptor(TA.prototype, k, { get = fn, configurable = true }, true)
  end
  function TA.prototype.subarray(self, a, b) a = a or 0; b = b or self.length; if a < 0 then a = self.length + a end; if b < 0 then b = self.length + b end; local o = l.__TS__New(getmetatable(self).constructor, math.max(0, b - a)); for i = a, b - 1 do o[i - a] = self[i] end; return o end
  TA.prototype.slice = TA.prototype.subarray
  function TA.prototype.set(self, src, off) off = off or 0; local n = src.length or #src; local o = src.__typed and 0 or (src.length and 0 or 1); for i = 0, n - 1 do self[off + i] = src[i + o] end end
  function TA.prototype.fill(self, v, a, b) for i = a or 0, (b or self.length) - 1 do self[i] = v end; return self end
  TA.prototype[Symbol.iterator] = function(self) local i = -1; return { next = function() i = i + 1; return { done = i >= self.length, value = self[i] } end } end
  local function make(name)
    local C = l.__TS__Class(); C.name = name; l.__TS__ClassExtends(C, TA)
    function C.prototype.____constructor(self, ...) TA.prototype.____constructor(self, ...) end
    function C.of(cls, ...) local a = table.pack(...); local o = l.__TS__New(cls, a.n); for i = 1, a.n do o[i - 1] = a[i] end; return o end
    function C.from(cls, src, fn)
      local items = {}
      if type(src) == "string" then for i = 1, #src do items[#items + 1] = src:sub(i, i) end
      else local n = src.length or #src; local o = (src.__typed or src.length) and 0 or 1; for i = 0, n - 1 do items[#items + 1] = src[i + o] end end
      local o = l.__TS__New(cls, #items)
      for i, v in ipairs(items) do if fn then o[i - 1] = fn(nil, v, i - 1) else o[i - 1] = v end end
      return o
    end
    _G[name] = C
  end
  for _, n in ipairs({ "Uint8Array", "Int8Array", "Uint16Array", "Int16Array", "Uint32Array", "Int32Array", "Float32Array", "Float64Array", "Uint8ClampedArray" }) do make(n) end
end
do
  local l = require("lualib_bundle")
  -- Iterator for anything: objects with Symbol.iterator, plain Lua arrays, strings.
  function __P.getIterator(_, x)
    if type(x) == "string" then local i = 0; return { next = function() i = i + 1; return { done = i > #x, value = x:sub(i, i) } end } end
    local f = x[Symbol.iterator]
    if f then return f(x) end
    local i = 0; local n = x.length or #x
    return { next = function() i = i + 1; return { done = i > n, value = x[i] } end }
  end
  local adapt = function(fn) return function(_, ...) return fn(...) end end
  Reflect = {
    ownKeys = function(_, o) local r = {} for k in pairs(o) do if type(k) == "string" or type(k) == "table" then r[#r + 1] = k end end return r end,
    has = function(_, o, k) return o[k] ~= nil end,
    get = function(_, o, k) return o[k] end,
    set = function(_, o, k, v) o[k] = v; return true end,
    apply = function(_, fn, this, args) return fn(this, table.unpack(args, 1, args.length or #args)) end,
    getPrototypeOf = __P.Object_getPrototypeOf, setPrototypeOf = __P.Object_setPrototypeOf,
    defineProperty = function(_, o, k, d) l.__TS__ObjectDefineProperty(o, k, d); return true end,
    getOwnPropertyDescriptor = adapt(l.__TS__ObjectGetOwnPropertyDescriptor),
    construct = function(_, C, args) return l.__TS__New(C, table.unpack(args, 1, args.length or #args)) end,
  }
end
do -- Other string methods TSTL lacks (byte-based, not UTF-16).
  function __P.str_lastIndexOf(_, s, sub, from)
    local last = -1; local i = 1
    while true do local a = s:find(sub, i, true); if not a or (from and a - 1 > from) then break end; last = a - 1; i = a + 1 end
    return last
  end
  function __P.str_codePointAt(_, s, i) return s:byte(i + 1) end
  function __P.str_at(_, s, i) if i < 0 then i = #s + i end; if i < 0 or i >= #s then return nil end; return s:sub(i + 1, i + 1) end
  function __P.str_normalize(_, s) return s end
  function __P.str_localeCompare(_, a, b) if a < b then return -1 elseif a > b then return 1 end return 0 end
  function __P.str_toLocaleUpperCase(_, s) return s:upper() end
  function __P.str_toLocaleLowerCase(_, s) return s:lower() end
end
do -- JSON (on CC: textutils.serialiseJSON / unserialiseJSON). Arrays = tables with [1] or empty with no keys.
  local l = require("lualib_bundle")
  local esc = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t", ["\b"] = "\\b", ["\f"] = "\\f" }
  local function enc(v, out)
    local t = type(v)
    if v == nil then out[#out + 1] = "null"
    elseif t == "boolean" then out[#out + 1] = tostring(v)
    elseif t == "number" then out[#out + 1] = (v ~= v or v == math.huge or v == -math.huge) and "null" or (v == math.floor(v) and string.format("%d", v) or string.format("%.17g", v))
    elseif t == "string" then out[#out + 1] = '"' .. (v:gsub('[%c"\\]', function(c) return esc[c] or string.format("\\u%04x", c:byte()) end)) .. '"'
    elseif t == "table" then
      if type(v.toJSON) == "function" then return enc(v:toJSON(), out) end
      if v[1] ~= nil or (next(v) == nil and getmetatable(v) == nil) then
        out[#out + 1] = "["; for i = 1, #v do if i > 1 then out[#out + 1] = "," end; enc(v[i], out) end; out[#out + 1] = "]"
      else
        out[#out + 1] = "{"; local first = true
        for k, x in pairs(v) do if type(k) == "string" and type(x) ~= "function" and not k:find("^__") then
          if not first then out[#out + 1] = "," end; first = false; enc(k, out); out[#out + 1] = ":"; enc(x, out) end end
        out[#out + 1] = "}"
      end
    else out[#out + 1] = "null" end
  end
  local function dec(s)
    local i = 1
    local function ws() i = s:find("[^ \t\r\n]", i) or #s + 1 end
    local val
    function val()
      ws(); local c = s:sub(i, i)
      if c == "{" then i = i + 1; local o = {}; ws(); if s:sub(i, i) == "}" then i = i + 1; return o end
        while true do ws(); local k = val(); ws(); i = i + 1; o[k] = val(); ws(); local d = s:sub(i, i); i = i + 1; if d == "}" then return o end end
      elseif c == "[" then i = i + 1; local a = {}; ws(); if s:sub(i, i) == "]" then i = i + 1; return a end
        while true do a[#a + 1] = val(); ws(); local d = s:sub(i, i); i = i + 1; if d == "]" then return a end end
      elseif c == '"' then local j, out = i + 1, {}
        while true do local ch = s:sub(j, j)
          if ch == '"' then i = j + 1; return table.concat(out) end
          if ch == "\\" then local e = s:sub(j + 1, j + 1)
            if e == "u" then out[#out + 1] = utf8 and utf8.char(tonumber(s:sub(j + 2, j + 5), 16)) or "?"; j = j + 6
            else out[#out + 1] = ({ n = "\n", r = "\r", t = "\t", b = "\b", f = "\f" })[e] or e; j = j + 2 end
          else out[#out + 1] = ch; j = j + 1 end end
      elseif s:sub(i, i + 3) == "true" then i = i + 4; return true
      elseif s:sub(i, i + 4) == "false" then i = i + 5; return false
      elseif s:sub(i, i + 3) == "null" then i = i + 4; return nil
      else local num = s:match("^-?%d+%.?%d*[eE]?[-+]?%d*", i); i = i + #num; return tonumber(num) end
    end
    return val()
  end
  JSON = {
    stringify = function(_, v) local out = {}; enc(v, out); return table.concat(out) end,
    parse = function(_, s) return dec(s) end,
  }
end
do -- Error as in JS. lualib's constructor sets an own `name = "Error"`, hiding the name a subclass puts
   -- on its prototype (Data.TaggedError does), ignores `options.cause`, and makes `stack` a raw Lua
   -- traceback. Here: name from the prototype; stack = "Name: message" plus Error.stackTraceLimit frames.
  local E = require("lualib_bundle").Error
  local construct = E.prototype.____constructor
  E.prototype.name = "Error"
  function E.prototype.____constructor(self, message, options)
    construct(self, message)
    rawset(self, "name", nil)
    if type(options) == "table" and options.cause ~= nil then self.cause = options.cause end
    local limit, frames = E.stackTraceLimit or 10, {}
    local traceback = rawget(self, "stack")
    if type(traceback) == "string" then
      for frame in traceback:gmatch("\n\t([^\n]+)") do
        if #frames >= limit then break end
        if not frame:find("^%(%.%.%.tail calls%.%.%.%)") then frames[#frames + 1] = "\n    at " .. frame end
      end
    end
    -- rawget: a subclass may define `message` as a getter over fields it sets after super() (SchemaError).
    local message = rawget(self, "message")
    local header = type(message) == "string" and message ~= "" and (tostring(self.name) .. ": " .. message) or tostring(self.name)
    self.stack = header .. table.concat(frames)
  end
end
do -- Array and string method calls on values typed `any`, which TSTL emits as plain method calls:
   -- the object's own method if it has one, else the array (or string) method.
  local l = require("lualib_bundle")
  local array = {
    push = l.__TS__ArrayPush, unshift = l.__TS__ArrayUnshift, slice = l.__TS__ArraySlice,
    splice = l.__TS__ArraySplice, concat = l.__TS__ArrayConcat, join = l.__TS__ArrayJoin,
    indexOf = l.__TS__ArrayIndexOf, includes = l.__TS__ArrayIncludes, map = l.__TS__ArrayMap,
    filter = l.__TS__ArrayFilter, forEach = l.__TS__ArrayForEach, reduce = l.__TS__ArrayReduce,
    some = l.__TS__ArraySome, every = l.__TS__ArrayEvery, find = l.__TS__ArrayFind,
    findIndex = l.__TS__ArrayFindIndex, sort = l.__TS__ArraySort, reverse = l.__TS__ArrayReverse,
    flat = l.__TS__ArrayFlat, flatMap = l.__TS__ArrayFlatMap, at = l.__TS__ArrayAt,
    pop = function(a) local n = #a; if n == 0 then return nil end; local v = a[n]; a[n] = nil; return v end,
    shift = function(a) return table.remove(a, 1) end,
  }
  local str = {
    slice = l.__TS__StringSlice, indexOf = l.__TS__StringIndexOf, includes = l.__TS__StringIncludes,
    startsWith = l.__TS__StringStartsWith, endsWith = l.__TS__StringEndsWith, trim = l.__TS__StringTrim,
    at = function(s, i) return __P.str_at(nil, s, i) end,
  }
  function __P.anyCall(_, o, name, ...)
    local kind, f = type(o), nil
    if kind == "string" then f = str[name]
    elseif kind == "table" then
      f = o[name]
      if f == nil then f = array[name] end
    end
    if f == nil then error("attempt to call method '" .. name .. "' of a " .. kind .. " value", 2) end
    return f(o, ...)
  end
end
