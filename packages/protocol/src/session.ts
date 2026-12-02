import * as Schema from "effect/Schema";

import { SessionId } from "./ids.ts";

/** Response to `POST /sessions` on the relay. */
export const CreateSessionResponse = Schema.Struct({
  sessionId: SessionId,
  /** Bearer token for the dev side. Never leaves the dev machine. */
  devToken: Schema.String,
  /** Embedded into the served agent.lua. Grants code execution on joined computers. */
  agentSecret: Schema.String,
  /** What the user types into the computer: `wget run <installUrl>`. */
  installUrl: Schema.String,
});

export type CreateSessionResponse = typeof CreateSessionResponse.Type;
