-- cc-effect dev agent
--
-- Served by the relay (or the local dev server) with the placeholders below
-- filled in. `wget run <install url>` installs it as the computer's startup
-- program; from then on it reconnects on every boot.
--
-- Responsibilities:
--   * hold one websocket to the relay
--   * receive files (chunked) and write them to disk
--   * run the user program as a coroutine under our own event loop, so it
--     can be killed/restarted without dropping the connection
--   * forward print/log output and errors (with tracebacks) to the dev CLI
--   * remember the last program it was told to run and start it on boot,
--     before (and whether or not) the dev CLI is reachable
--
-- Keep this file dependency-free and small: it is the only thing a user ever
-- installs by hand.

local RELAY_URL = "__RELAY_WS_URL__"     -- e.g. wss://relay.example/ws/agent/<session>
local AGENT_SECRET = "__AGENT_SECRET__"
local INSTALL_URL = "__INSTALL_URL__"
local PROTOCOL = 1
local CLOSE_SESSION_DELETED = 4001 -- relay closed the socket for good; reconnecting cannot help

local ROOT = "/.cc-effect"
local AGENT_PATH = ROOT .. "/agent.lua"
local MANIFEST_PATH = ROOT .. "/manifest"
local PROGRAM_PATH = ROOT .. "/program"  -- { entry, args } of the last Restart
local APP_DIR = "/app"

-- ---------------------------------------------------------------------------
-- install
-- ---------------------------------------------------------------------------

local function install()
  local running = shell and shell.getRunningProgram() or ""
  if "/" .. running == AGENT_PATH then return end

  local response = assert(http.get(INSTALL_URL), "could not re-download agent from " .. INSTALL_URL)
  local source = response.readAll()
  response.close()

  fs.makeDir(ROOT)
  local f = fs.open(AGENT_PATH, "w")
  f.write(source)
  f.close()

  local startup = fs.open("/startup.lua", "w")
  startup.write('shell.run("' .. AGENT_PATH .. '")\n')
  startup.close()
  print("cc-effect agent installed. It will start on every boot.")
end

-- ---------------------------------------------------------------------------
-- state
-- ---------------------------------------------------------------------------

local WS_URL = RELAY_URL .. "?id=" .. os.getComputerID()

local ws                       -- open websocket handle, or nil
local connecting = false
local reconnectTimer
local backoff = 1

local program                  -- running coroutine, or nil
local programFilter            -- event filter returned by the last yield
local pendingChunks = {}       -- path -> { total, received, parts = {} }

local function readManifest()
  if not fs.exists(MANIFEST_PATH) then return {} end
  local f = fs.open(MANIFEST_PATH, "r")
  local data = textutils.unserialise(f.readAll()) or {}
  f.close()
  return data
end

local function writeManifest(manifest)
  local f = fs.open(MANIFEST_PATH, "w")
  f.write(textutils.serialise(manifest))
  f.close()
end

local function readProgram()
  if not fs.exists(PROGRAM_PATH) then return nil end
  local f = fs.open(PROGRAM_PATH, "r")
  local data = textutils.unserialise(f.readAll())
  f.close()
  if type(data) ~= "table" or type(data.entry) ~= "string" then return nil end
  return data
end

local function writeProgram(entry, args)
  fs.makeDir(ROOT)
  local f = fs.open(PROGRAM_PATH, "w")
  f.write(textutils.serialise({ entry = entry, args = args or {} }))
  f.close()
end

local function send(message)
  if not ws then return end
  local ok = pcall(ws.send, textutils.serialiseJSON(message))
  if not ok then ws = nil end
end

local function log(level, text)
  send({ _tag = "Log", level = level, text = text, ts = os.epoch("utc") })
end

-- ---------------------------------------------------------------------------
-- user program
-- ---------------------------------------------------------------------------

-- Status lines are shown only while no program owns the terminal.
local function status(text)
  if program then return end
  local old = term.getTextColour()
  if term.isColour() then term.setTextColour(colours.lightBlue) end
  print("[cc-effect] " .. text)
  term.setTextColour(old)
end

local function stopProgram()
  program, programFilter = nil, nil
end

local function makeEnv()
  local env = setmetatable({}, { __index = _ENV })
  env.print = function(...)
    local parts = table.pack(...)
    for i = 1, parts.n do parts[i] = tostring(parts[i]) end
    log("info", table.concat(parts, " "))
    return print(...)
  end
  env.printError = function(...)
    local parts = table.pack(...)
    for i = 1, parts.n do parts[i] = tostring(parts[i]) end
    log("error", table.concat(parts, " "))
    return printError(...)
  end
  -- @cc-effect/cc's logger draws on the terminal and calls this, so Effect.log reaches the CLI too.
  env.__ccEffectLog = function(level, text) log(level, text) end
  env.shell = shell
  -- A fresh require/package per program, as the shell gives each program: otherwise modules a
  -- program loaded stay cached in the agent's package.loaded and the next run reuses them.
  env.require, env.package = require("cc.require").make(env, APP_DIR)
  return env
end

local function startProgram(entry, args)
  stopProgram()
  local path = fs.combine(APP_DIR, entry)
  local fn, loadErr = loadfile(path, "t", makeEnv())
  if not fn then
    send({ _tag = "ProgramError", text = tostring(loadErr), traceback = textutils.json_null })
    status("could not load " .. entry .. ": " .. tostring(loadErr))
    return
  end
  program = coroutine.create(function()
    local ok, err = xpcall(function() return fn(table.unpack(args or {})) end, debug.traceback)
    if not ok then error(err, 0) end
  end)
  programFilter = nil
  term.clear()
  term.setCursorPos(1, 1)
end

local function resumeProgram(event)
  if not program then return end
  if programFilter ~= nil and programFilter ~= event[1] and event[1] ~= "terminate" then return end

  local ok, result = coroutine.resume(program, table.unpack(event, 1, event.n))
  if not ok then
    printError(result)
    send({ _tag = "ProgramError", text = tostring(result), traceback = tostring(result) })
    stopProgram()
    status("program crashed; waiting for changes")
  elseif coroutine.status(program) == "dead" then
    send({ _tag = "ProgramExited", ok = true })
    stopProgram()
    status("program finished; waiting for changes")
  else
    programFilter = result
  end
end

-- ---------------------------------------------------------------------------
-- messages from dev
-- ---------------------------------------------------------------------------

local handlers = {}

function handlers.PutFile(msg)
  local entry = pendingChunks[msg.path]
  if not entry or msg.index == 0 then
    entry = { total = msg.total, received = 0, parts = {} }
    pendingChunks[msg.path] = entry
  end
  if entry.parts[msg.index + 1] == nil then
    entry.parts[msg.index + 1] = msg.chunk
    entry.received = entry.received + 1
  end
  if entry.received < entry.total then return end

  pendingChunks[msg.path] = nil
  local path = fs.combine(APP_DIR, msg.path)
  fs.makeDir(fs.getDir(path))
  local f = fs.open(path, "w")
  f.write(table.concat(entry.parts))
  f.close()

  local manifest = readManifest()
  manifest[msg.path] = msg.hash
  writeManifest(manifest)
  status("received " .. msg.path)
end

function handlers.DeleteFile(msg)
  fs.delete(fs.combine(APP_DIR, msg.path))
  local manifest = readManifest()
  manifest[msg.path] = nil
  writeManifest(manifest)
end

-- Starts a program and kicks the new coroutine so it runs up to its first yield.
local function runProgram(entry, args)
  startProgram(entry, args)
  resumeProgram(table.pack("cc_effect_start"))
end

function handlers.Restart(msg)
  writeProgram(msg.entry, msg.args)
  runProgram(msg.entry, msg.args)
end

function handlers.Stop()
  -- An explicit stop also means "don't start it on the next boot".
  fs.delete(PROGRAM_PATH)
  stopProgram()
  status("program stopped")
  send({ _tag = "ProgramExited", ok = false })
end

function handlers.Eval(msg)
  local fn, err = load(msg.code, "=eval", "t", makeEnv())
  if not fn then
    send({ _tag = "EvalResult", reqId = msg.reqId, ok = false, value = tostring(err) })
    return
  end
  local results = table.pack(pcall(fn))
  local ok = table.remove(results, 1)
  local out = {}
  for i = 1, results.n - 1 do out[i] = textutils.serialise(results[i], { compact = true }) end
  send({ _tag = "EvalResult", reqId = msg.reqId, ok = ok, value = table.concat(out, ", ") })
end

local function onMessage(raw)
  local msg = textutils.unserialiseJSON(raw)
  if type(msg) ~= "table" then return end
  local handler = handlers[msg._tag]
  if handler then handler(msg) end
end

-- ---------------------------------------------------------------------------
-- connection
-- ---------------------------------------------------------------------------

local function connect()
  if connecting or ws then return end
  if not (http and http.websocketAsync) then
    status("HTTP is disabled on this computer; running offline")
    return
  end
  connecting = true
  http.websocketAsync(WS_URL, { Authorization = "Bearer " .. AGENT_SECRET })
end

local function scheduleReconnect(reason)
  ws, connecting = nil, false
  status(reason .. "; retrying in " .. backoff .. "s")
  reconnectTimer = os.startTimer(backoff)
  backoff = math.min(backoff * 2, 30)
end

local function onConnected(handle)
  ws, connecting, backoff = handle, false, 1
  status("connected; waiting for code from the dev CLI")
  local kind = turtle and "turtle" or pocket and "pocket" or commands and "command" or "computer"
  send({
    _tag = "Hello",
    protocol = PROTOCOL,
    id = os.getComputerID(),
    -- serialiseJSON drops nil fields; the protocol needs an explicit null.
    label = os.getComputerLabel() or textutils.json_null,
    kind = kind,
    manifest = readManifest(),
  })
end

-- ---------------------------------------------------------------------------
-- main loop
-- ---------------------------------------------------------------------------

local function main()
  install()

  -- Run the last program we were given straight away: it keeps working with no dev CLI or relay
  -- around. When dev connects it pushes any newer build and sends Restart, as usual.
  local saved = readProgram()
  if saved and fs.exists(fs.combine(APP_DIR, saved.entry)) then
    runProgram(saved.entry, saved.args)
  end

  status("connecting to relay (computer #" .. os.getComputerID() .. ")")
  connect()

  while true do
    local event = table.pack(os.pullEventRaw())
    local name = event[1]

    if name == "websocket_success" and event[2] == WS_URL then
      onConnected(event[3])
    elseif name == "websocket_failure" and event[2] == WS_URL then
      scheduleReconnect("connection failed: " .. tostring(event[3]))
    elseif name == "websocket_closed" and event[2] == WS_URL then
      if event[4] == CLOSE_SESSION_DELETED then
        ws, connecting = nil, false
        status("this dev session was deleted; run the new wget command from cc-effect dev")
      else
        scheduleReconnect("disconnected")
      end
    elseif name == "websocket_message" and event[2] == WS_URL then
      onMessage(event[3])
    elseif name == "timer" and event[2] == reconnectTimer then
      reconnectTimer = nil
      connect()
    elseif name == "terminate" and not program then
      if ws then ws.close() end
      status("agent stopped; reboot or run startup to reconnect")
      return
    else
      resumeProgram(event)
    end
  end
end

main()
