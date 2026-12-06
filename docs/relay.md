# Relay

`apps/relay` is a Cloudflare Worker with one `Session` Durable Object per dev session, deployed with
Alchemy (`bun run deploy`; first `bun run --cwd apps/relay alchemy profile edit --add Cloudflare`; tear down with
`bun run --cwd apps/relay alchemy destroy`).

| Route                         | Purpose                                                           |
| ----------------------------- | ----------------------------------------------------------------- |
| `POST /sessions`              | Mint a session, returns `CreateSessionResponse`                   |
| `GET /s/:session/:secret`     | `agent.lua` with credentials baked in (what `wget run` downloads) |
| `GET /ws/dev/:session`        | Dev CLI websocket (`Authorization: Bearer <devToken>`)            |
| `GET /ws/agent/:session?id=N` | Agent websocket (`Authorization: Bearer <agentSecret>`)           |

Routing (`@cc-effect/relay-core`) is pure: the Durable Object can be evicted and rehydrated at any
time (websocket hibernation), so connection state lives in socket tags and is passed in on every
call. The in-process local relay of `cc-effect dev` (`apps/cli/src/services/LocalRelay.ts`, see
[cli.md](cli.md#the-local-relay)) uses the same functions, with connections held in memory.

## Roadmap

- Rate limiting on `POST /sessions`; session expiry via a Durable Object alarm.
