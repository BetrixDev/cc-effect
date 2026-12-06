import { createServer } from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { SessionId } from "@cc-effect/protocol";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { WebSocket } from "ws";

import { localRelayRoutes } from "./LocalRelay.ts";

interface Frame {
  readonly _tag?: string;
  readonly from?: number | null;
  readonly code?: string;
  readonly message?: {
    readonly _tag: string;
    readonly id?: number | null;
    readonly reason?: string;
  };
}

interface Peer {
  readonly frames: Array<Frame>;
  readonly raw: Array<string>;
  readonly send: (value: unknown) => void;
  readonly sendRaw: (text: string) => void;
  readonly waitFor: (predicate: (frame: Frame) => boolean) => Promise<Frame>;
  readonly closed: Promise<number>;
  readonly close: () => void;
}

const session = {
  sessionId: SessionId.make("sess1"),
  devToken: "dev-token",
  agentSecret: "agent-secret",
  installUrl: "http://192.0.2.1:4318/s/sess1/agent-secret",
};

let base = "";
let scope: Scope.Closeable | undefined;

beforeAll(async () => {
  scope = await Effect.runPromise(Scope.make());

  const services = await Effect.runPromise(
    Layer.buildWithScope(
      HttpRouter.serve(localRelayRoutes(session, "http://192.0.2.1:4318"), {
        disableLogger: true,
        disableListenLog: true,
      }).pipe(Layer.provideMerge(NodeHttpServer.layer(createServer, { port: 0, host: "127.0.0.1" }))),
      scope,
    ),
  );

  const address = Context.get(services, HttpServer.HttpServer).address;

  base = address._tag === "UnixPathAddress" ? "" : `127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (scope !== undefined) {
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
});

const connect = (path: string, token: string) =>
  new Promise<Peer>((resolve, reject) => {
    const socket = new WebSocket(`ws://${base}${path}`, { headers: { authorization: `Bearer ${token}` } });
    const frames: Array<Frame> = [];
    const raw: Array<string> = [];
    const waiters: Array<() => void> = [];

    const closed = new Promise<number>((done) => {
      socket.on("close", (code) => {
        done(code);
      });
    });

    socket.on("message", (data) => {
      const text = String(data);

      raw.push(text);

      frames.push(JSON.parse(text));

      for (const wake of waiters.splice(0)) {
        wake();
      }
    });

    const waitFor = (predicate: (frame: Frame) => boolean) =>
      new Promise<Frame>((done, fail) => {
        const timer = setTimeout(() => {
          fail(new Error(`timed out; got ${JSON.stringify(frames)}`));
        }, 2000);

        const check = () => {
          const found = frames.find(predicate);

          if (found === undefined) {
            waiters.push(check);
          } else {
            clearTimeout(timer);

            done(found);
          }
        };

        check();
      });

    socket.on("open", () => {
      resolve({
        frames,
        raw,
        send: (value) => {
          socket.send(JSON.stringify(value));
        },
        sendRaw: (text) => {
          socket.send(text);
        },
        waitFor,
        closed,
        close: () => {
          socket.close();
        },
      });
    });

    socket.on("unexpected-response", (_request, response) => {
      reject(new Error(`status ${response.statusCode}`));
    });

    socket.on("error", reject);
  });

const tagged = (tag: string) => (frame: Frame) => frame.message?._tag === tag || frame._tag === tag;

const devPath = `/ws/dev/${session.sessionId}`;

const agentPath = (id: number) => `/ws/agent/${session.sessionId}?id=${id}`;

describe("local relay", () => {
  it("serves agent.lua for the session's secret only", async () => {
    const ok = await fetch(`http://${base}/s/${session.sessionId}/${session.agentSecret}`);

    const lua = await ok.text();

    expect(ok.status).toBe(200);
    expect(lua).toContain(`ws://192.0.2.1:4318/ws/agent/${session.sessionId}`);
    expect(lua).toContain(session.agentSecret);

    expect((await fetch(`http://${base}/s/${session.sessionId}/wrong`)).status).toBe(404);

    expect((await fetch(`http://${base}/s/other/${session.agentSecret}`)).status).toBe(404);
  });

  it("refuses bad tokens and computer ids", async () => {
    await expect(connect(devPath, "wrong")).rejects.toThrow("status 403");

    await expect(connect(agentPath(1), "wrong")).rejects.toThrow("status 403");

    await expect(connect(`/ws/agent/${session.sessionId}`, session.agentSecret)).rejects.toThrow(
      "status 403",
    );

    await expect(connect(`/ws/dev/other`, session.devToken)).rejects.toThrow("status 404");
  });

  it("routes between the dev CLI and agents", async () => {
    const dev = await connect(devPath, session.devToken);

    const one = await connect(agentPath(1), session.agentSecret);

    await dev.waitFor((frame) => tagged("AgentJoined")(frame) && frame.message?.id === 1);

    const two = await connect(agentPath(2), session.agentSecret);

    await dev.waitFor((frame) => tagged("AgentJoined")(frame) && frame.message?.id === 2);

    dev.send({ to: [2], message: { _tag: "Eval", reqId: "x", code: "print('é')" } });

    const evaluated = await two.waitFor(tagged("Eval"));

    expect(evaluated.code).toBe("print('é')");

    const frame = two.raw.at(-1) ?? "";

    expect(new TextEncoder().encode(frame).length).toBe(frame.length);

    dev.send({ message: { _tag: "Stop" } });

    await one.waitFor(tagged("Stop"));

    await two.waitFor(tagged("Stop"));

    expect(one.frames.some(tagged("Eval"))).toBe(false);

    one.send({ _tag: "Log", level: "info", text: "hello", ts: 1 });

    const log = await dev.waitFor(tagged("Log"));

    expect(log.from).toBe(1);

    one.sendRaw("not json");

    const refused = await dev.waitFor(tagged("Rejected"));

    expect(refused.message?.id).toBe(1);

    two.close();

    await dev.waitFor((frame) => tagged("AgentLeft")(frame) && frame.message?.id === 2);

    one.close();

    dev.close();
  });

  it("closes a replaced dev connection with 4000, and a replaced agent without AgentLeft", async () => {
    const first = await connect(devPath, session.devToken);

    const second = await connect(devPath, session.devToken);

    expect(await first.closed).toBe(4000);

    const agent = await connect(agentPath(7), session.agentSecret);

    await second.waitFor((frame) => tagged("AgentJoined")(frame) && frame.message?.id === 7);

    const again = await connect(agentPath(7), session.agentSecret);

    expect(await agent.closed).toBe(4000);

    second.send({ to: [7], message: { _tag: "Stop" } });

    await again.waitFor(tagged("Stop"));

    expect(second.frames.some(tagged("AgentLeft"))).toBe(false);

    again.close();

    second.close();
  });
});
