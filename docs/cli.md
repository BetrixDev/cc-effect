# `cc-effect` CLI

## `cc-effect dev`

1. Open a session on the relay: the public relay, or an in-process one for localhost/LAN.
2. Print `wget run <installUrl>` for the user to type on each computer.
3. Watch and rebuild with TSTL (`Bundler`).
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
2. Builds the project with its own `tstl` (`dist/main.lua`), then rebuilds on every change under `src/`
   (debounced 150 ms). A failed build is logged and the computers keep the last good version.
3. Pushes a changed bundle to every connected computer as `PutFile` chunks of 16K characters, then sends
   `Restart`. A rebuild with an identical hash (e.g. a comment-only edit) pushes nothing.
4. When a computer connects (`Hello`), it gets the latest bundle if its manifest hash differs, then a `Restart`.
5. `print` / `printError` output, crashes (with traceback) and exits are printed as `[label #id] ...`.

The program lives at `/app/<entry>` on the computer (`--entry`, default `main.lua`).

Frames to agents are pure ASCII: the relay escapes non-ASCII as `\uXXXX` (`asciiJson` in the protocol
package) because CC strings are bytes, and CC's JSON decoder rebuilds UTF-8 from the escapes. Chunks are a
quarter of `MAX_FRAME_BYTES` so even a fully escaped chunk stays under CC's 128 KiB message limit.
