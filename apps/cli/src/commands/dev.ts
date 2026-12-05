import { MAX_FRAME_BYTES } from "@cc-effect/protocol";
import type { ComputerId, CreateSessionResponse, DevInbound } from "@cc-effect/protocol";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { Bundler } from "../services/Bundler.ts";
import type { Bundle } from "../services/Bundler.ts";
import { makeDevChannel } from "../services/DevChannel.ts";
import { RelayClient } from "../services/RelayClient.ts";
import { openSession } from "../services/SessionStore.ts";

const CHUNK_CHARS = MAX_FRAME_BYTES / 4;

const chunksOf = (code: string) =>
  Array.from({ length: Math.max(1, Math.ceil(code.length / CHUNK_CHARS)) }, (_, index) =>
    code.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS),
  );

const targetOf = (to: Option.Option<ComputerId>) =>
  Option.match(to, { onNone: () => ({}), onSome: (id) => ({ to: [id] }) });

const runSession = Effect.fn("runSession")(function* (
  session: CreateSessionResponse,
  root: string,
  entry: string,
) {
  const bundler = yield* Bundler;
  const channel = yield* makeDevChannel(new URL(session.installUrl).origin, session);
  const latest = yield* Ref.make(Option.none<Bundle>());
  const labels = yield* Ref.make(new Map<ComputerId, string>());

  const nameOf = (id: ComputerId | null) =>
    Ref.get(labels).pipe(
      Effect.map((known) => (id === null ? "relay" : `${known.get(id) ?? "computer"} #${id}`)),
    );

  const restart = (to: Option.Option<ComputerId>) =>
    channel.send({ ...targetOf(to), message: { _tag: "Restart", entry, args: [] } });

  const push = Effect.fn("push")(function* (bundle: Bundle, to: Option.Option<ComputerId>) {
    const chunks = chunksOf(bundle.code);

    yield* Effect.forEach(
      chunks,
      (chunk, index) =>
        channel.send({
          ...targetOf(to),
          message: { _tag: "PutFile", path: entry, hash: bundle.hash, index, total: chunks.length, chunk },
        }),
      { discard: true },
    );

    yield* restart(to);
  });

  const handle = Effect.fn("handle")(function* ({ from, message }: DevInbound) {
    const name = yield* nameOf(from);

    switch (message._tag) {
      case "AgentJoined": {
        return yield* Console.log(`+ computer #${message.id} connected`);
      }

      case "AgentLeft": {
        return yield* Console.log(`- ${yield* nameOf(message.id)} disconnected`);
      }

      case "Hello": {
        if (from === null) {
          return;
        }

        yield* Ref.update(labels, (known) => new Map(known).set(from, message.label ?? "computer"));

        const bundle = yield* Ref.get(latest);

        if (Option.isNone(bundle)) {
          return;
        }

        return yield* message.manifest[entry] === bundle.value.hash
          ? restart(Option.some(from))
          : push(bundle.value, Option.some(from));
      }

      case "Log": {
        const line = `[${name}] ${message.text}`;

        return yield* message.level === "error" || message.level === "warn"
          ? Console.error(line)
          : Console.log(line);
      }

      case "ProgramError": {
        return yield* Console.error(`[${name}] crashed: ${message.traceback ?? message.text}`);
      }

      case "ProgramExited": {
        return yield* Console.log(`[${name}] program ${message.ok ? "finished" : "stopped"}`);
      }

      case "Rejected": {
        const who = message.id === null ? "this CLI" : yield* nameOf(message.id);

        return yield* Console.error(`relay rejected a frame from ${who}: ${message.reason}`);
      }

      case "EvalResult": {
        return yield* Console.log(`[${name}] ${message.ok ? "=" : "!"} ${message.value}`);
      }
    }
  });

  yield* Effect.forever(Queue.take(channel.inbound).pipe(Effect.flatMap(handle))).pipe(Effect.forkScoped);

  yield* bundler.watch(root).pipe(
    Stream.runForEach((bundle) =>
      Ref.getAndSet(latest, Option.some(bundle)).pipe(
        Effect.flatMap((previous) =>
          Option.exists(previous, (old) => old.hash === bundle.hash)
            ? Console.log("build unchanged")
            : Console.log(`built ${bundle.hash}, pushing`).pipe(Effect.andThen(push(bundle, Option.none()))),
        ),
      ),
    ),
    Effect.forkScoped,
  );

  return yield* channel.takenOver;
}, Effect.scoped);

/** `cc-effect dev`: opens a relay session, then rebuilds, pushes and restarts on every change. */
export const dev = Command.make(
  "dev",
  {
    relay: Flag.String("relay").pipe(
      Flag.withDescription("Relay base URL. Omit to run a local relay (localhost/LAN only)."),
      Flag.optional,
    ),
    project: Flag.Directory("project").pipe(
      Flag.withDescription(
        "Project to build: src/main.ts, compiled with @cc-effect/toolchain to dist/main.lua.",
      ),
      Flag.withDefault("."),
    ),
    newSession: Flag.Boolean("new-session").pipe(
      Flag.withDescription("Ignore the saved session; computers must run the new wget command."),
      Flag.withDefault(false),
    ),
    entry: Flag.String("entry").pipe(
      Flag.withDescription("File name of the program on the computer, under /app."),
      Flag.withDefault("main.lua"),
    ),
  },
  Effect.fn(
    function* ({ relay, project, newSession, entry }) {
      const path = yield* Path.Path;
      const root = path.resolve(project);
      const { session, resumed } = yield* openSession(relay, root, newSession);

      yield* Console.log(
        resumed
          ? `Resumed session ${session.sessionId}: computers set up earlier reconnect on their own.`
          : `New session ${session.sessionId}.`,
      );

      yield* Console.log(`To add a computer, run on it:\n\n  wget run ${session.installUrl}\n`);

      return yield* runSession(session, root, entry).pipe(
        Effect.catchTag("SessionTakenOver", (error) => Console.error(error.message)),
      );
    },
    Effect.provide(Layer.mergeAll(RelayClient.layer, Bundler.layer)),
  ),
).pipe(
  Command.withDescription(
    "Open a relay session, then watch, push and hot-restart on every connected computer.",
  ),
);
