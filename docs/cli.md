# `cc-effect` CLI

## `cc-effect dev`

1. Open a session on the relay: the public relay, or an in-process one for localhost/LAN.
2. Print `wget run <installUrl>` for the user to type on each computer.
3. Watch and rebuild with `@cc-effect/toolchain` (`Bundler`).
4. Diff against each agent's manifest, push changed files in chunks, then send `Restart`.
5. Stream `Log` / `ProgramError` back, mapping Lua tracebacks to TS through source maps.

Steps 1–2 work. Steps 3–5 are the roadmap below.

## Roadmap

- Dev websocket, `Bundler.watch` (a Stream of changed files), push and restart on change.
- In-process relay (`Bun.serve` + `@cc-effect/relay-core`) when `--relay` is omitted.
- Source-map loading for traceback rewriting.
- `build`: minify, size report against CC's 1 MB default disk, optional paste upload for `wget run`.

## The dev loop

```sh
bun apps/cli/src/main.ts dev --relay <relay-url> --project examples/hello
```

1. Creates a session and prints `wget run <install-url>` for each computer.
2. Builds the project's `src/main.ts` with `@cc-effect/toolchain` (`dist/main.lua`), then rebuilds on every change under `src/`
   (debounced 150 ms). A failed build is logged and the computers keep the last good version.
3. Pushes a changed bundle to every connected computer as `PutFile` chunks of 16K characters, then sends
   `Restart`. A rebuild with an identical hash (e.g. a comment-only edit) pushes nothing.
4. When a computer connects (`Hello`), it gets the latest bundle if its manifest hash differs, then a `Restart`.
5. `print` / `printError` output, crashes (with traceback) and exits are printed as `[label #id] ...`.

The program lives at `/app/<entry>` on the computer (`--entry`, default `main.lua`).

Each `Restart` is saved to `/.cc-effect/program` on the computer. On boot the agent runs that program
first, then connects in the background, so a computer keeps running its last program with no `cc-effect dev`
or relay around. Once dev is back it pushes any newer build and restarts the program as usual. A `Stop`
clears the saved program.

Frames to agents are pure ASCII: the relay escapes non-ASCII as `\uXXXX` (`asciiJson` in the protocol
package) because CC strings are bytes, and CC's JSON decoder rebuilds UTF-8 from the escapes. Chunks are a
quarter of `MAX_FRAME_BYTES` so even a fully escaped chunk stays under CC's 128 KiB message limit.

## Sessions are reused

`dev` saves its session to `<project>/.cc-effect/session.json` (gitignored: it holds the dev token). On
the next run it checks the session with `GET /sessions/:id` and reuses it, so computers that ran the
`wget` command once reconnect by themselves. `--new-session` starts over; computers then need the new
`wget` command. A different `--relay` also starts a new session.

The relay keeps one dev connection per session. A second `cc-effect dev` on the same session takes
it over, and the first stops with `another cc-effect dev took over session ...` instead of
reconnecting (which would take it back, over and over).

## Seeing failures

- `Effect.log` from `@cc-effect/cc`'s logger reaches the CLI as `Log` messages: the agent gives the
  program a `__ccEffectLog(level, text)` global, and the logger calls it as well as drawing the line.
- On the computer, the agent prints `[cc-effect] ...` status lines while no program is running:
  connecting, connected, connection failures with CC's error message, received files, crashes and exits.
- In the CLI, `relay rejected a frame from ...` means the relay dropped a message that did not match the
  protocol, with the schema error as the reason.
