import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

import Relay from "./src/worker.ts";

/**
 * `bun run deploy` (alchemy deploy) provisions the Worker, the Session
 * Durable Object namespace and its migrations. `bun run dev` runs it locally.
 * First time: `bunx alchemy profile edit --add Cloudflare`.
 */
export default Alchemy.Stack(
  "cc-effect-relay",
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const relay = yield* Relay;

    return { url: relay.url };
  }),
);
