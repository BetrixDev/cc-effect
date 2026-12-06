import { CreateSessionResponse } from "@cc-effect/protocol";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { originOf, RelayClient } from "./RelayClient.ts";
import type { RelayTarget } from "./RelayClient.ts";

const SavedSession = Schema.fromJsonString(
  Schema.Struct({ relay: Schema.String, session: CreateSessionResponse }),
);

/**
 * Reuses the project's saved session (`.cc-effect/session.json`) while its relay still accepts it, so
 * computers that were set up once reconnect on their own. Otherwise creates a session and saves it.
 * A local session is reused whenever its origin (LAN address and port) is unchanged: this process is
 * its relay, so there is nothing to ask. `fresh` deletes the saved remote session before replacing it.
 */
export const openSession = Effect.fn("openSession")(function* (
  target: RelayTarget,
  project: string,
  fresh: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* RelayClient;
  const file = path.join(project, ".cc-effect", "session.json");
  const origin = originOf(target);

  const saved = yield* fs
    .readFileString(file)
    .pipe(Effect.flatMap(Schema.decodeEffect(SavedSession)), Effect.option);

  if (fresh && Option.isSome(saved) && target._tag === "Remote" && saved.value.relay === origin) {
    yield* client
      .deleteSession(saved.value.relay, saved.value.session)
      .pipe(Effect.catch((error) => Effect.logDebug("could not delete the replaced session", error)));
  }

  if (!fresh && Option.isSome(saved) && saved.value.relay === origin) {
    const valid =
      target._tag === "Local" || (yield* client.checkSession(saved.value.relay, saved.value.session));

    if (valid) {
      return { session: saved.value.session, resumed: true };
    }
  }

  const session = yield* client.createSession(target);

  const encoded = yield* Schema.encodeEffect(SavedSession)({ relay: origin, session }).pipe(Effect.orDie);

  yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(Effect.orDie);

  yield* fs.writeFileString(file, encoded).pipe(Effect.orDie);

  return { session, resumed: false };
});
