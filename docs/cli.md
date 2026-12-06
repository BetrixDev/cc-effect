# `cc-effect` CLI

## `cc-effect dev`

1. Open a session on the relay: the hosted relay by default, a self-hosted one (`--relay`), or an
   in-process one for localhost/LAN (`--local`).
2. Print `wget run <installUrl>` for the user to type on each computer.
3. Watch and rebuild with `@cc-effect/toolchain` (`Bundler`).
4. Diff against each agent's manifest, push changed files in chunks, then send `Restart`.
5. Stream `Log` / `ProgramError` back, mapping Lua tracebacks to TS through source maps.

Steps 1–4 work; source-mapped tracebacks (step 5) are on the roadmap below.

## `cc-effect build`

```sh
bun apps/cli/src/main.ts build --project examples/hello                   # writes dist/main.lua
bun apps/cli/src/main.ts build --project examples/hello --upload auto     # and uploads it
```

`--upload` puts the bundle on a paste site and prints what to type on the computer, so a program can be
installed the usual CC way, with no relay:

| `--upload` | Host                                           | On the computer                                           |
| ---------- | ---------------------------------------------- | --------------------------------------------------------- |
| `pastebin` | pastebin.com, unlisted, never expires          | `pastebin run <code>` / `pastebin get <code> startup.lua` |
| `catbox`   | catbox.moe, no account needed                  | `wget run <url>` / `wget <url> startup.lua`               |
| `auto`     | Pastebin when there is a key, otherwise catbox |                                                           |

- Pastebin needs an API dev key: set `PASTEBIN_API_KEY` or pass `--pastebin-key` (from
  https://pastebin.com/doc_api, once logged in). Free accounts take pastes up to 512 KiB, and `build`
  refuses a larger bundle before sending it; use `--upload catbox` for those.
- Every upload is a new paste. Catbox files are permanent and cannot be deleted without an account.
- CC:Tweaked must be allowed to reach the host. Both are public, so the default HTTP rules allow them.

## Roadmap

- Run builds off the main thread: `@cc-effect/toolchain` builds synchronously, so each rebuild (~1 s,
  much longer on a cold cache) pauses the local relay; agents and the dev socket reconnect after it.
- Source-map loading for traceback rewriting.
- `build`: minify, size report against CC's 1 MB default disk.

## The dev loop

```sh
bun apps/cli/src/main.ts dev --project examples/hello                       # hosted relay
bun apps/cli/src/main.ts dev --local --project examples/hello               # local relay
bun apps/cli/src/main.ts dev --relay <relay-url> --project examples/hello   # self-hosted relay
```

The relay is chosen in this order: `--local`, then `--relay`, then the `CC_EFFECT_RELAY` environment
variable, then the hosted relay (`DEFAULT_RELAY_URL` in `apps/cli/src/services/RelayDefaults.ts`).
`--local` and `--relay` together are an error.

Every request to a relay carries a `cc-effect-protocol` header. A relay that cannot serve this CLI answers
426 with the reason, and `dev` prints it and exits instead of retrying. When a computer's agent speaks a
different protocol from the CLI, `dev` pushes nothing to it and prints the `wget` command that updates it.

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

## The local relay

With `--local`, `dev` runs the relay in-process (`apps/cli/src/services/LocalRelay.ts`: the routes of
`apps/relay`, built on `@cc-effect/relay-core`, with connections held in memory). It listens on every
interface at `--port` (default 4318) and prints install URLs with `--host` (default: this machine's
first LAN IPv4), so it works for singleplayer and for a server elsewhere on the LAN.

CC:Tweaked refuses private and loopback addresses by default. Allow the dev machine in the world's
`serverconfig/computercraft-server.toml` (singleplayer and servers alike), above the `$private` deny rule:

```toml
[[http.rules]]
host = "192.168.1.20"   # the address in the printed wget URL
action = "allow"
```

Keep the port fixed: the saved session is reused while the advertised address and port stay the same, so
computers reconnect after a restart of `dev`. A different `--host`/`--port` (or a new LAN IP) starts a new
session.

## Sessions are reused

`dev` saves its session to `<project>/.cc-effect/session.json` (gitignored: it holds the dev token). On
the next run it checks the session with `GET /sessions/:id` and reuses it, so computers that ran the
`wget` command once reconnect by themselves. `--new-session` starts over; computers then need the new
`wget` command, and the old session is deleted on the relay. A different `--relay` also starts a new session. With the local relay there is no
check: `dev` is the relay, so the saved session is valid whenever its address is unchanged.

The relay keeps one dev connection per session. A second `cc-effect dev` on the same session takes
it over, and the first stops with `another cc-effect dev took over session ...` instead of
reconnecting (which would take it back, over and over).

The hosted relay deletes a session after 30 days with nothing connected (`SESSION_IDLE_TTL_MS`). The next
`dev` then opens a new one, and computers need the new `wget` command. A computer whose session is deleted
while it is connected stops reconnecting and says so on its screen.

## Seeing failures

- `Effect.log` from `@cc-effect/cc`'s logger reaches the CLI as `Log` messages: the agent gives the
  program a `__ccEffectLog(level, text)` global, and the logger calls it as well as drawing the line.
- On the computer, the agent prints `[cc-effect] ...` status lines while no program is running:
  connecting, connected, connection failures with CC's error message, received files, crashes and exits.
- In the CLI, `relay rejected a frame from ...` means the relay dropped a message that did not match the
  protocol, with the schema error as the reason. The relay also drops, and reports once every 10 s, frames
  from a socket that sends too fast (a print loop on a computer) and frames too large for CC.
