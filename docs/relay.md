# Relay

`apps/relay` is a Cloudflare Worker with one `Session` Durable Object per dev session, deployed with
Alchemy. First time: `bun run --cwd apps/relay alchemy profile edit --add Cloudflare`.

| Stage     | Deploy                                                          | URL                                   |
| --------- | --------------------------------------------------------------- | ------------------------------------- |
| `prod`    | `bun run deploy` (from the repo root)                           | `https://relay.cc-effect.com`         |
| `staging` | `bun run --cwd apps/relay deploy --env-file stages/staging.env` | `https://relay-staging.cc-effect.com` |
| personal  | `bun run --cwd apps/relay deploy`                               | workers.dev only                      |

The stage comes from `ALCHEMY_STAGE` in `apps/relay/stages/<stage>.env` (`--stage` alone is not enough:
the Worker reads `ALCHEMY_STAGE` to pick its custom domain, `RELAY_DOMAINS` in `src/worker.ts`). The env
files work the same from PowerShell and POSIX shells. The `cc-effect.com` zone must be in the Cloudflare account. The CLI
defaults to the `prod` URL; try staging with `CC_EFFECT_RELAY=https://relay-staging.cc-effect.com`. Tear a
stage down with `bun run --cwd apps/relay alchemy destroy --env-file stages/<stage>.env`.

| Route                         | Purpose                                                           |
| ----------------------------- | ----------------------------------------------------------------- |
| `POST /sessions`              | Mint a session, returns `CreateSessionResponse`                   |
| `GET /sessions/:session`      | 204 while the session exists and the dev token matches, else 404  |
| `DELETE /sessions/:session`   | Delete the session (dev token); its sockets close with 4001       |
| `GET /s/:session/:secret`     | `agent.lua` with credentials baked in (what `wget run` downloads) |
| `GET /ws/dev/:session`        | Dev CLI websocket (`Authorization: Bearer <devToken>`)            |
| `GET /ws/agent/:session?id=N` | Agent websocket (`Authorization: Bearer <agentSecret>`)           |
| `GET /health`                 | `{ ok, protocol: { min, max } }`                                  |

Routing (`@cc-effect/relay-core`) is pure: the Durable Object can be evicted and rehydrated at any
time (websocket hibernation), so connection state lives in socket tags and is passed in on every
call. The in-process local relay of `cc-effect dev` (`apps/cli/src/services/LocalRelay.ts`, see
[cli.md](cli.md#the-local-relay)) uses the same functions, with connections held in memory.

## Versions

Dev requests (`/sessions*`, `/ws/dev`) must send `cc-effect-protocol: <n>` with
`MIN_DEV_PROTOCOL <= n <= PROTOCOL_VERSION`; otherwise the relay answers 426 with a message for the user
(`devProtocolProblem` in relay-core). Agents announce their protocol in `Hello`, and the CLI decides what
to do with an old one: agents never update themselves, so the fix is to run `wget` again.

## Limits

The relay is shared by everyone who uses the hosted one, so it caps what one session can cost. The
numbers live in `packages/relay-core/src/limits.ts`.

| Limit                    | Value                   | Over it                                                   |
| ------------------------ | ----------------------- | --------------------------------------------------------- |
| New sessions per IP      | 20 a minute             | 429 (Cloudflare rate-limit binding; fails open on errors) |
| Computers per session    | 64                      | the agent's upgrade gets 429                              |
| Frame read from a socket | 256 KiB                 | dropped before decoding, `Rejected` to the dev side       |
| Frame sent to an agent   | 128 KiB once escaped    | dropped, `Rejected` (CC's websocket message limit)        |
| Agent frames             | burst 200, then 50/s    | dropped; the dev side hears about it at most every 10 s   |
| Dev frames               | burst 400, then 100/s   | dropped, same notice                                      |
| Idle session             | 30 days with no sockets | a Durable Object alarm deletes it (`SESSION_IDLE_TTL_MS`) |

Throttle buckets are in memory: a Durable Object that was evicted was idle, so its buckets start full.
The size checks and protocol check are in relay-core, so the local relay applies the same frame limits.

Invocation logs are off (`observability.logs.invocationLogs: false`): install URLs carry the agent
secret in their path, and the Worker logs only events without secrets.

## Roadmap

- Agents that were offline when their session expired or was deleted never see close code 4001, so they
  retry every 30 s against a 404 indefinitely. The agent should give up after repeated refusals.
