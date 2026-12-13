-- Snake installer.
--   wget run https://cc-effect.com/programs/snake/install.lua
--   install.lua update   fetch the latest version, keep the scores, reboot
--   install.lua remove   delete Snake and its scores

local DEFAULT_SOURCE = "https://cc-effect.com/programs/snake"
local DIR = "/snake"
local PROGRAM = DIR .. "/snake.lua"
local CONFIG = DIR .. "/config"
local STARTUP = "/startup.lua"
local MARKER = "-- Snake startup"
local STARTUP_TEXT = MARKER .. "\nshell.run(\"" .. PROGRAM .. "\")\n"

local mode = ({ ... })[1]

local function say(colour, text)
  if term.isColour() then term.setTextColour(colour) end
  print(text)
  term.setTextColour(colours.white)
end

local function fail(text)
  say(colours.red, text)
  error("", 0)
end

local function readFile(path, binary)
  local file = fs.open(path, binary and "rb" or "r")
  if not file then return nil end
  local text = file.readAll()
  file.close()
  return text
end

local function writeFile(path, text, binary)
  local file, reason = fs.open(path, binary and "wb" or "w")
  if not file then fail("Couldn't write " .. path .. ": " .. tostring(reason)) end
  file.write(text)
  file.close()
end

local function ask(question)
  write(question .. " (y/n) ")
  local answer = (read() or ""):lower()
  return answer == "y" or answer == "yes"
end

local function ours(path)
  local text = fs.exists(path) and not fs.isDir(path) and readFile(path) or nil
  return text ~= nil and text:sub(1, #MARKER) == MARKER
end

local function source()
  local text = readFile(CONFIG)
  local config = text and textutils.unserialise(text)
  if type(config) == "table" and type(config.source) == "string" then return config.source end
  return DEFAULT_SOURCE
end

local function remove()
  if not ask("Delete Snake and its scores?") then return end
  fs.delete(DIR)
  if ours(STARTUP) then fs.delete(STARTUP) end
  say(colours.green, "Snake removed.")
end

local function checkSetup()
  local monitor = peripheral.find("monitor")
  if not monitor then
    say(colours.orange, "No monitor found: Snake plays on this computer's screen instead.")
  elseif not monitor.isColour() then
    say(colours.orange, "That monitor is black and white: use an Advanced Monitor so you can touch it.")
  end
end

local function download(url)
  for _ = 1, 5 do
    local response, reason = http.get(url, nil, true)
    if not response then fail("Couldn't download " .. url .. ": " .. tostring(reason)) end
    local code = response.getResponseCode()
    local headers = response.getResponseHeaders()
    local body = response.readAll() or ""
    response.close()
    local location = headers.Location or headers.location
    if code < 300 or code >= 400 or not location then return body end
    if location:sub(1, 1) == "/" then location = url:match("^(%a+://[^/]+)") .. location end
    url = location
  end
  fail("Too many redirects downloading Snake.")
end

local function install(updating)
  if not http then fail("The HTTP API is off: ask the server owner to enable it in CC: Tweaked's config.") end

  local from = source()
  say(colours.lightBlue, "Downloading Snake from " .. from)

  local body = download(from .. "/snake.lua")
  local compiled, problem = load(body, "=snake", "t", {})
  if not compiled then fail("The download isn't a Lua program (" .. tostring(problem) .. "). Try again later.") end

  local existing = fs.exists(PROGRAM) and fs.getSize(PROGRAM) or 0
  local free = fs.getFreeSpace("/")
  if free ~= "unlimited" and free + existing < #body + 2048 then
    fail(("Not enough space: Snake needs %d KB, this computer has %d KB free."):format(
      math.ceil(#body / 1024), math.floor((free + existing) / 1024)))
  end

  fs.makeDir(DIR)
  if fs.exists(PROGRAM) then fs.delete(PROGRAM) end
  writeFile(PROGRAM, body, true)
  say(colours.green, ("Installed %s (%d KB)."):format(PROGRAM, math.ceil(#body / 1024)))

  if not fs.exists(STARTUP) or ours(STARTUP) then
    writeFile(STARTUP, STARTUP_TEXT)
  elseif not updating and ask(STARTUP .. " already exists. Replace it so Snake starts with the computer?") then
    writeFile(STARTUP, STARTUP_TEXT)
  elseif not updating then
    say(colours.orange, "Left " .. STARTUP .. " alone: add  shell.run(\"" .. PROGRAM .. "\")  to it yourself.")
  end

  if updating then
    say(colours.lightBlue, "Restarting...")
    sleep(1)
    os.reboot()
  end

  checkSetup()
  say(colours.lightBlue, "Starting Snake. Hold Ctrl+T to stop it.")
  sleep(1)
  shell.run(PROGRAM)
end

if mode == "remove" then
  remove()
else
  install(mode == "update")
end
