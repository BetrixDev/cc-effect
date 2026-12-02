# Wire protocol

`@cc-effect/protocol` is shared by the dev CLI and the relay. `agent.lua` follows it by convention.

- Every websocket frame is one JSON value. The dev CLI sends `DevEnvelope` (`to` + `message`). The
  relay unwraps it and forwards only `message` to each addressed agent. Agents send bare
  `AgentMessage`s, and the relay wraps them in `DevInbound`, stamping `from` with the computer id
  it accepted at connect time.
- `agent.lua` decodes frames with `textutils.unserialiseJSON`, so shapes stay flat and JSON-native:
  no Dates, no bigints, no Option encodings.
- CC caps websocket messages at 128 KiB by default, so files are sent as `PutFile` chunks no larger
  than `MAX_FRAME_BYTES`.

## Message notes

- `Hello.manifest` maps path to content hash, so the CLI pushes only changed files on reconnect.
- `Log.ts` is `os.epoch("utc")` on the computer.
- `ProgramError.traceback` is the raw Lua traceback; the CLI maps it back to TS through source maps.
- `PutFile.index` / `total`: the agent writes the file once every chunk has arrived.
- `AgentJoined` / `AgentLeft` come from the relay, which is the only party that knows who is connected.
