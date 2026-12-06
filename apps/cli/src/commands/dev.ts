import { networkInterfaces } from "node:os";
import { MAX_FRAME_BYTES, PROTOCOL_VERSION } from "@cc-effect/protocol";
import * as BunHttpServer from "@effect/platform-bun/BunHttpServer";
import type { ComputerId, CreateSessionResponse, DevInbound } from "@cc-effect/protocol";
import * as CliError from "effect/cli/CliError";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Cause from "effect/Cause";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Bundler } from "../services/Bundler.ts";
import type { Bundle } from "../services/Bundler.ts";
import { makeDevChannel } from "../services/DevChannel.ts";
import { localRelayRoutes } from "../services/LocalRelay.ts";
import { RelayClient, RelayTarget } from "../services/RelayClient.ts";
import { DEFAULT_RELAY_URL } from "../services/RelayDefaults.ts";
import { openSession } from "../services/SessionStore.ts";

const CHUNK_CHARS = MAX_FRAME_BYTES / 4;

const chunksOf = (code: string) =>
  Array.from({ length: Math.max(1, Math.ceil(code.length / CHUNK_CHARS)) }, (_, index) =>
    code.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS),
  );

const targetOf = (to: Option.Option<ComputerId>) =>
  Option.match(to, { onNone: () => ({}), onSome: (id) => ({ to: [id] }) });

const DEFAULT_PORT = 4318;

/** `--local` and `--relay` name two different relays. */
export class ConflictingRelayFlags extends Schema.TaggedError<
  ConflictingRelayFlags,
  { readonly brand: unique symbol }
>()("ConflictingRelayFlags", {}) {
  override get message() {
    return "pass either --local or --relay, not both";
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

export class LocalRelayUnavailable extends Schema.TaggedError<
  LocalRelayUnavailable,
  { readonly brand: unique symbol }
>()("LocalRelayUnavailable", {
  port: Schema.Finite,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `could not start the local relay on port ${this.port} (in use? pass --port)`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((address) => address !== undefined && address.family === "IPv4" && !address.internal)?.address ??
  "127.0.0.1";

const startLocalRelay = (session: CreateSessionResponse, origin: string, port: number) =>
  Layer.build(
    HttpRouter.serve(localRelayRoutes(session, origin), { disableLogger: true, disableListenLog: true }).pipe(
      Layer.provide(BunHttpServer.layer({ port, hostname: "0.0.0.0" })),
    ),
  ).pipe(
    Effect.catchCause((cause) =>
      Effect.fail(new LocalRelayUnavailable({ port, cause: Cause.squash(cause) })),
    ),
  );

const runSession = Effect.fn("runSession")(function* (
  session: CreateSessionResponse,
  relay: string,
  root: string,
  entry: string,
) {
  const bundler = yield* Bundler;
  const channel = yield* makeDevChannel(relay, session);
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

        if (message.protocol !== PROTOCOL_VERSION) {
          return yield* Console.error(
            [
              `${yield* nameOf(from)} runs agent protocol ${message.protocol}; this CLI speaks ${PROTOCOL_VERSION}.`,
              "Nothing is pushed to it until you update its agent by running on it:",
              "",
              `  wget run ${session.installUrl}`,
              "",
            ].join("\n"),
          );
        }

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
    local: Flag.Boolean("local").pipe(
      Flag.withDescription(
        "Run the relay on this machine instead of the hosted one: works offline, but only computers on your LAN can reach it.",
      ),
      Flag.withDefault(false),
    ),
    relay: Flag.String("relay").pipe(
      Flag.withDescription(
        `Relay base URL, for a self-hosted relay. Default: the CC_EFFECT_RELAY environment variable, else ${DEFAULT_RELAY_URL}.`,
      ),
      Flag.withFallbackConfig(Config.String("CC_EFFECT_RELAY")),
      Flag.optional,
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("Local relay port (with --local). Keep it fixed so computers reconnect."),
      Flag.withDefault(DEFAULT_PORT),
    ),
    host: Flag.String("host").pipe(
      Flag.withDescription(
        "Address computers use to reach the local relay (with --local). Default: this machine's LAN IPv4.",
      ),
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
    function* ({ local, relay, port, host, project, newSession, entry }) {
      const path = yield* Path.Path;
      const root = path.resolve(project);

      if (local && Option.isSome(relay)) {
        return yield* new ConflictingRelayFlags();
      }

      const target = local
        ? RelayTarget.Local({ origin: `http://${Option.getOrElse(host, lanAddress)}:${port}` })
        : RelayTarget.Remote({ url: Option.getOrElse(relay, () => DEFAULT_RELAY_URL) });

      const { session, resumed } = yield* openSession(target, root, newSession);

      if (target._tag === "Local") {
        yield* startLocalRelay(session, target.origin, port);

        yield* Console.log(
          [
            `Local relay on ${target.origin}.`,
            "",
            "CC:Tweaked blocks LAN and localhost addresses by default. Paste this into the world's",
            'serverconfig/computercraft-server.toml, above the `host = "$private"` deny rule:',
            "",
            "  [[http.rules]]",
            `  host = "${new URL(target.origin).hostname}"`,
            '  action = "allow"',
            "",
          ].join("\n"),
        );
      }

      yield* Console.log(
        resumed
          ? `Resumed session ${session.sessionId}: computers set up earlier reconnect on their own.`
          : `New session ${session.sessionId}.`,
      );

      yield* Console.log(`To add a computer, run on it:\n\n  wget run ${session.installUrl}\n`);

      const channelRelay =
        target._tag === "Local" ? `http://127.0.0.1:${port}` : new URL(session.installUrl).origin;

      return yield* runSession(session, channelRelay, root, entry).pipe(
        Effect.catchTag("SessionTakenOver", (error) => Console.error(error.message)),
      );
    },
    Effect.scoped,
    Effect.provide(Layer.mergeAll(RelayClient.layer, Bundler.layer)),
  ),
).pipe(
  Command.withDescription(
    "Open a relay session (the hosted relay unless --local or --relay), then watch, push and hot-restart on every connected computer.",
  ),
);
