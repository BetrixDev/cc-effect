import { CreateSessionResponse } from "@cc-effect/protocol";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { RelayClient } from "./RelayClient.ts";

const SavedSession = Schema.fromJsonString(
  Schema.Struct({ relay: Schema.String, session: CreateSessionResponse }),
);

/**
 * Reuses the project's saved session (`.cc-effect/session.json`) while the relay still accepts it, so
 * computers that were set up once reconnect on their own. Otherwise creates a session and saves it.
 */
export const openSession = Effect.fn("openSession")(function* (
  relay: Option.Option<string>,
  project: string,
  fresh: boolean,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* RelayClient;
  const file = path.join(project, ".cc-effect", "session.json");
  const origin = Option.map(relay, (url) => new URL(url).origin);

  const saved = fresh
    ? Option.none()
    : yield* fs.readFileString(file).pipe(Effect.flatMap(Schema.decodeEffect(SavedSession)), Effect.option);

  if (Option.isSome(saved) && Option.exists(origin, (url) => url === saved.value.relay)) {
    const valid = yield* client.checkSession(saved.value.relay, saved.value.session);

    if (valid) {
      return { session: saved.value.session, resumed: true };
    }
  }

  const session = yield* client.createSession(relay);

  const encoded = yield* Schema.encodeEffect(SavedSession)({
    relay: Option.getOrElse(origin, () => ""),
    session,
  }).pipe(Effect.orDie);

  yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(Effect.orDie);

  yield* fs.writeFileString(file, encoded).pipe(Effect.orDie);

  return { session, resumed: false };
});
