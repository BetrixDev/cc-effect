-- Minimal JS-compatible RegExp: backtracking matcher over bytes (ASCII-accurate; UTF-8 matched bytewise).
-- Supports: literals, ., [classes] incl. ranges/negation/\d\w\s, ^ $ \b \B, (groups), (?:), (?<name>),
-- (?=) (?!) (?<=) (?<!), | , * + ? {n} {n,} {n,m} and lazy variants, \1 backrefs, flags g i m s y (u ignored).
do
  local l = require("lualib_bundle")
  local function isDigit(c) return c:match("^%d$") ~= nil end
  local function isWord(c) return c:match("^[%w_]$") ~= nil end
  local function isSpace(c) return c:match("^[ \t\n\r\f\v]$") ~= nil or c == "\194\160" end
  local classEsc = {
    d = isDigit, w = isWord, s = isSpace,
    D = function(c) return not isDigit(c) end, W = function(c) return not isWord(c) end, S = function(c) return not isSpace(c) end,
  }
  local simpleEsc = { n = "\n", r = "\r", t = "\t", f = "\f", v = "\v", ["0"] = "\0" }
  local function utf8char(cp)
    if cp < 0x80 then return string.char(cp) end
    if cp < 0x800 then return string.char(0xC0 + math.floor(cp / 64), 0x80 + cp % 64) end
    if cp < 0x10000 then return string.char(0xE0 + math.floor(cp / 4096), 0x80 + math.floor(cp / 64) % 64, 0x80 + cp % 64) end
    return string.char(0xF0 + math.floor(cp / 262144), 0x80 + math.floor(cp / 4096) % 64, 0x80 + math.floor(cp / 64) % 64, 0x80 + cp % 64)
  end

  local function parse(src, flags)
    local pos, ncap, names = 1, 0, {}
    local icase, dotall = flags:find("i") ~= nil, flags:find("s") ~= nil
    local function peek(k) return src:sub(pos, pos + (k or 1) - 1) end
    local function eat() local c = src:sub(pos, pos); pos = pos + 1; return c end
    local function escapeChar()
      local c = eat()
      if classEsc[c] then return classEsc[c] end
      if simpleEsc[c] then return simpleEsc[c] end
      if c == "x" then local h = src:sub(pos, pos + 1); pos = pos + 2; return string.char(tonumber(h, 16)) end
      if c == "u" then
        if peek() == "{" then local close = src:find("}", pos, true); local h = src:sub(pos + 1, close - 1); pos = close + 1; return utf8char(tonumber(h, 16)) end
        local h = src:sub(pos, pos + 3); pos = pos + 4; return utf8char(tonumber(h, 16))
      end
      return c
    end
    local parseAlt
    local function parseClass()
      local neg = false
      if peek() == "^" then neg = true; pos = pos + 1 end
      local items = {}
      while pos <= #src and peek() ~= "]" do
        local c = eat()
        local lo = c == "\\" and escapeChar() or c
        if type(lo) == "string" and #lo == 1 and peek() == "-" and src:sub(pos + 1, pos + 1) ~= "]" and pos + 1 <= #src then
          pos = pos + 1
          local hc = eat(); local hi = hc == "\\" and escapeChar() or hc
          items[#items + 1] = { lo:byte(), hi:byte() }
        else items[#items + 1] = lo end
      end
      eat()
      local function inClass(c)
        local b = c:byte()
        for _, it in ipairs(items) do
          local ty = type(it)
          if ty == "function" then if it(c) then return true end
          elseif ty == "table" then if b and b >= it[1] and b <= it[2] then return true end
          elseif it == c then return true end
        end
        return false
      end
      local f = inClass
      if icase then f = function(c) return inClass(c) or inClass(c:lower()) or inClass(c:upper()) end end
      if neg then return { t = "pred", f = function(c) return not f(c) end } end
      return { t = "pred", f = f }
    end
    local function parseAtom()
      local c = eat()
      if c == "(" then
        local node
        if peek(2) == "?:" then pos = pos + 2; node = { t = "group", node = parseAlt() }
        elseif peek(2) == "?=" then pos = pos + 2; node = { t = "look", node = parseAlt(), neg = false }
        elseif peek(2) == "?!" then pos = pos + 2; node = { t = "look", node = parseAlt(), neg = true }
        elseif peek(3) == "?<=" then pos = pos + 3; node = { t = "behind", node = parseAlt(), neg = false }
        elseif peek(3) == "?<!" then pos = pos + 3; node = { t = "behind", node = parseAlt(), neg = true }
        elseif peek(2) == "?<" then
          local close = src:find(">", pos, true); local name = src:sub(pos + 2, close - 1); pos = close + 1
          ncap = ncap + 1; names[name] = ncap; node = { t = "group", cap = ncap, node = parseAlt() }
        else ncap = ncap + 1; local idx = ncap; node = { t = "group", cap = idx, node = parseAlt() } end
        eat()
        return node
      elseif c == "[" then return parseClass()
      elseif c == "." then return { t = "pred", f = dotall and function() return true end or function(ch) return ch ~= "\n" and ch ~= "\r" end }
      elseif c == "^" then return { t = "bol" }
      elseif c == "$" then return { t = "eol" }
      elseif c == "\\" then
        local n = peek()
        if n == "b" or n == "B" then pos = pos + 1; return { t = "wordb", neg = n == "B" } end
        if n:match("^[1-9]$") then pos = pos + 1; return { t = "backref", n = tonumber(n) } end
        local e = escapeChar()
        if type(e) == "function" then return { t = "pred", f = e } end
        return { t = "lit", s = e }
      end
      return { t = "lit", s = c }
    end
    local function parseTerm()
      local atom = parseAtom()
      while true do
        local c, min, max = peek(), nil, nil
        if c == "*" then min, max = 0, math.huge; pos = pos + 1
        elseif c == "+" then min, max = 1, math.huge; pos = pos + 1
        elseif c == "?" then min, max = 0, 1; pos = pos + 1
        elseif c == "{" then
          local a, b, close = src:match("^{(%d+)(,?%d*)}()", pos)
          if not a then break end
          min = tonumber(a); if b == "" then max = min elseif b == "," then max = math.huge else max = tonumber(b:sub(2)) end
          pos = close
        else break end
        local lazy = false
        if peek() == "?" then lazy = true; pos = pos + 1 end
        atom = { t = "rep", node = atom, min = min, max = max, lazy = lazy }
      end
      return atom
    end
    local function parseSeq()
      local items = {}
      while pos <= #src and peek() ~= "|" and peek() ~= ")" do items[#items + 1] = parseTerm() end
      return { t = "seq", items = items }
    end
    parseAlt = function()
      local alts = { parseSeq() }
      while peek() == "|" do pos = pos + 1; alts[#alts + 1] = parseSeq() end
      return #alts == 1 and alts[1] or { t = "alt", alts = alts }
    end
    local root = parseAlt()
    if pos <= #src then error("RegExp: unexpected '" .. src:sub(pos, pos) .. "' in /" .. src .. "/") end
    return root, ncap, names
  end

  local function compile(root, flags)
    local icase, multiline = flags:find("i") ~= nil, flags:find("m") ~= nil
    return function(str, start, sticky)
      local n, caps = #str, {}
      local function snapshot() local c = {}; for k, v in pairs(caps) do c[k] = v end; return c end
      local function restore(c) for k in pairs(caps) do caps[k] = nil end; for k, v in pairs(c) do caps[k] = v end end
      local m
      m = function(node, i, k)
        local t = node.t
        if t == "lit" then
          local s = node.s; local e = i + #s - 1
          if e > n then return nil end
          local sub = str:sub(i, e)
          if sub == s or (icase and sub:lower() == s:lower()) then return k(e + 1) end
          return nil
        elseif t == "pred" then
          if i <= n and node.f(str:sub(i, i)) then return k(i + 1) end
          return nil
        elseif t == "seq" then
          local items = node.items
          local function step(j, idx)
            if idx > #items then return k(j) end
            return m(items[idx], j, function(j2) return step(j2, idx + 1) end)
          end
          return step(i, 1)
        elseif t == "alt" then
          for _, a in ipairs(node.alts) do local r = m(a, i, k); if r then return r end end
          return nil
        elseif t == "group" then
          if not node.cap then return m(node.node, i, k) end
          local cap = node.cap
          return m(node.node, i, function(j)
            local prev = caps[cap]; caps[cap] = { i, j }
            local r = k(j); if not r then caps[cap] = prev end
            return r
          end)
        elseif t == "look" then
          local saved = snapshot()
          local r = m(node.node, i, function(j) return j end)
          if node.neg then restore(saved) end
          if (r ~= nil) ~= node.neg then
            local r2 = k(i); if not r2 then restore(saved) end; return r2
          end
          restore(saved); return nil
        elseif t == "behind" then
          local saved, found = snapshot(), false
          for j = i, 1, -1 do if m(node.node, j, function(e) return e == i and e or nil end) then found = true; break end end
          if node.neg then restore(saved) end
          if found ~= node.neg then local r2 = k(i); if not r2 then restore(saved) end; return r2 end
          restore(saved); return nil
        elseif t == "rep" then
          local min, max, sub = node.min, node.max, node.node
          local function try(count, j)
            local function more(j2) if j2 == j and count >= min then return nil end; return try(count + 1, j2) end
            if node.lazy then
              if count >= min then local r = k(j); if r then return r end end
              if count < max then return m(sub, j, more) end
              return nil
            end
            if count < max then local r = m(sub, j, more); if r then return r end end
            if count >= min then return k(j) end
            return nil
          end
          return try(0, i)
        elseif t == "bol" then
          if i == 1 or (multiline and str:sub(i - 1, i - 1) == "\n") then return k(i) end
          return nil
        elseif t == "eol" then
          if i == n + 1 or (multiline and str:sub(i, i) == "\n") then return k(i) end
          return nil
        elseif t == "wordb" then
          local a = i > 1 and isWord(str:sub(i - 1, i - 1)); local b = i <= n and isWord(str:sub(i, i))
          if (a ~= b) ~= node.neg then return k(i) end
          return nil
        elseif t == "backref" then
          local c = caps[node.n]; if not c then return k(i) end
          return m({ t = "lit", s = str:sub(c[1], c[2] - 1) }, i, k)
        end
        error("RegExp: bad node " .. tostring(t))
      end
      local last = sticky and start or n + 1
      for s = start, last do
        for key in pairs(caps) do caps[key] = nil end
        local e = m(root, s, function(j) return j end)
        if e then return s, e, caps end
      end
      return nil
    end
  end

  RegExp = l.__TS__Class(); RegExp.name = "RegExp"
  RegExp.prototype.__isRegExp = true
  function RegExp.prototype.____constructor(self, src, flags)
    if type(src) == "table" and src.__isRegExp then flags = flags or src.flags; src = src.source end
    self.source = src or "(?:)"; self.flags = flags or ""
    self.global = self.flags:find("g") ~= nil; self.sticky = self.flags:find("y") ~= nil
    self.ignoreCase = self.flags:find("i") ~= nil; self.multiline = self.flags:find("m") ~= nil
    self.lastIndex = 0
    local root, ncap, names = parse(self.source, self.flags)
    self.__match, self.__ncap, self.__names = compile(root, self.flags), ncap, names
  end
  function RegExp.prototype.exec(self, str)
    str = tostring(str)
    local useLast = self.global or self.sticky
    local start = useLast and self.lastIndex + 1 or 1
    if start > #str + 1 then self.lastIndex = 0; return nil end
    local s, e, caps = self.__match(str, start, self.sticky)
    if not s then if useLast then self.lastIndex = 0 end; return nil end
    if useLast then self.lastIndex = e - 1 end
    local result = { str:sub(s, e - 1) }
    for i = 1, self.__ncap do local c = caps[i]; result[i + 1] = c and str:sub(c[1], c[2] - 1) or nil end
    result.index, result.input = s - 1, str
    if next(self.__names) then result.groups = {}; for name, i in pairs(self.__names) do result.groups[name] = result[i + 1] end end
    result.__n = self.__ncap + 1
    return result
  end
  function RegExp.prototype.test(self, str) return self:exec(str) ~= nil end
  function RegExp.prototype.toString(self) return "/" .. self.source .. "/" .. self.flags end
  function __P.RegExp(_, src, flags) return l.__TS__New(RegExp, src, flags) end

  -- Iterate matches: fn(match) per match; all if global, else first only.
  local function eachMatch(re, str, all, fn)
    local saved = re.lastIndex
    local r = l.__TS__New(RegExp, re.source, re.flags:find("g") and re.flags or re.flags .. "g")
    r.lastIndex = 0
    while true do
      local m = r:exec(str)
      if not m then break end
      fn(m)
      if not all then break end
      if #m[1] == 0 then r.lastIndex = r.lastIndex + 1 end
    end
    re.lastIndex = saved
  end
  local function expand(repl, m, str)
    return (repl:gsub("%$([%$&`']?)(%d?%d?)(<?[%w_]*>?)", function(sym, num, name)
      if sym == "$" then return "$" .. num .. name end
      if sym == "&" then return m[1] .. num .. name end
      if sym == "`" then return str:sub(1, m.index) .. num .. name end
      if sym == "'" then return str:sub(m.index + #m[1] + 1) .. num .. name end
      if num ~= "" then return (m[tonumber(num) + 1] or "") .. name end
      if name:match("^<.+>$") and m.groups then return m.groups[name:sub(2, -2)] or "" end
      return "$" .. name
    end))
  end
  local function regexReplace(str, re, repl, all)
    local out, last = {}, 1
    eachMatch(re, str, all, function(m)
      out[#out + 1] = str:sub(last, m.index)
      if type(repl) == "function" then
        local args = {}
        for i = 1, m.__n do args[i] = m[i] end
        args[m.__n + 1] = m.index; args[m.__n + 2] = str
        out[#out + 1] = tostring(repl(nil, table.unpack(args, 1, m.__n + 2)))
      else out[#out + 1] = expand(tostring(repl), m, str) end
      last = m.index + #m[1] + 1
    end)
    out[#out + 1] = str:sub(last)
    return table.concat(out)
  end
  local origReplace, origReplaceAll, origSplit = l.__TS__StringReplace, l.__TS__StringReplaceAll, l.__TS__StringSplit
  l.__TS__StringReplace = function(str, pat, repl)
    if type(pat) == "table" and pat.__isRegExp then return regexReplace(str, pat, repl, pat.global) end
    return origReplace(str, pat, repl)
  end
  l.__TS__StringReplaceAll = function(str, pat, repl)
    if type(pat) == "table" and pat.__isRegExp then return regexReplace(str, pat, repl, true) end
    return origReplaceAll(str, pat, repl)
  end
  l.__TS__StringSplit = function(str, sep, limit)
    if type(sep) == "table" and sep.__isRegExp then
      local out, last = {}, 1
      eachMatch(sep, str, true, function(m)
        if #m[1] == 0 and m.index + 1 == last then return end
        out[#out + 1] = str:sub(last, m.index)
        for i = 2, m.__n do out[#out + 1] = m[i] end
        last = m.index + #m[1] + 1
      end)
      out[#out + 1] = str:sub(last)
      if limit then while #out > limit do table.remove(out) end end
      return out
    end
    return origSplit(str, sep, limit)
  end
  function __P.str_match(_, str, re)
    if type(re) ~= "table" or not re.__isRegExp then re = l.__TS__New(RegExp, re) end
    if not re.global then return re:exec(str) end
    local out = {}
    eachMatch(re, str, true, function(m) out[#out + 1] = m[1] end)
    if #out == 0 then return nil end
    return out
  end
  function __P.str_matchAll(_, str, re)
    local out = {}
    eachMatch(re, str, true, function(m) out[#out + 1] = m end)
    return l.__TS__ArrayValues and l.__TS__ArrayValues(out) or __P.getIterator(nil, out)
  end
  function __P.str_search(_, str, re)
    if type(re) ~= "table" or not re.__isRegExp then re = l.__TS__New(RegExp, re) end
    local s = re.__match(str, 1, false)
    return s and s - 1 or -1
  end
end
