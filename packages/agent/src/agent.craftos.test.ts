import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";
import { WebSocketServer } from "ws";
import { renderAgent } from "./index.ts";

const CHUNK = 24 * 1024;

const ticker = join(import.meta.dirname, "..", "fixtures", "ticker.ts");

interface Received {
  readonly _tag: string;
  readonly text?: string;
  readonly ok?: boolean;
  readonly protocol?: number;
  readonly kind?: string;
  readonly authorised: boolean;
}

type DevMessage =
  | {
      readonly _tag: "PutFile";
      readonly path: string;
      readonly hash: string;
      readonly index: number;
      readonly total: number;
      readonly chunk: string;
    }
  | { readonly _tag: "Restart"; readonly entry: string; readonly args: ReadonlyArray<string> }
  | { readonly _tag: "Eval"; readonly reqId: string; readonly code: string };

const devServer = async (program: string, pushes: number) => {
  const received: Array<Received> = [];
  let agent = "";
  let pushed = 0;

  const server = createServer((request, response) => {
    response.end(request.url === "/agent.lua" ? agent : "");
  });

  const sockets = new WebSocketServer({ server, path: "/ws" });

  sockets.on("connection", (socket, request) => {
    const authorised = request.headers.authorization === "Bearer secret";

    const send = (value: DevMessage) => {
      socket.send(JSON.stringify(value));
    };

    const push = () => {
      pushed += 1;

      const code = `${program}\n-- push ${pushed}`;
      const hash = createHash("sha256").update(code).digest("hex");
      const total = Math.ceil(code.length / CHUNK);

      for (let index = 0; index < total; index += 1) {
        const chunk = code.slice(index * CHUNK, (index + 1) * CHUNK);

        send({ _tag: "PutFile", path: "main.lua", hash, index, total, chunk });
      }

      send({ _tag: "Restart", entry: "main.lua", args: [] });
    };

    socket.on("message", (data) => {
      const message: Received = { ...JSON.parse(String(data)), authorised };

      received.push(message);

      if (message._tag === "Hello") {
        push();
      } else if (message._tag === "Log" && message.text === "tick 1" && pushed < pushes) {
        push();
      } else if (message._tag === "ProgramExited") {
        send({ _tag: "Eval", reqId: "shutdown", code: "os.shutdown()" });
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;

  agent = renderAgent({
    relayWsUrl: `ws://127.0.0.1:${port}/ws`,
    agentSecret: "secret",
    installUrl: `http://127.0.0.1:${port}/agent.lua`,
  });

  return {
    agent,
    received,
    close: () => {
      sockets.close();

      server.close();
    },
  };
};

describe.skipIf(!(await hasJdk()))("agent.lua on a headless CC: Tweaked computer", () => {
  it("installs itself, receives a program, runs it and forwards Effect.log", async () => {
    const dev = await devServer(build({ entry: ticker }).code, 1);

    try {
      const run = await runOnCraftOS(dev.agent, { http: true, tickMs: 5, seconds: 20 });

      const logs = dev.received.filter((m) => m._tag === "Log").map((m) => m.text);

      expect(run.ending).toBe("shut down");

      expect(dev.received[0]).toMatchObject({
        _tag: "Hello",
        protocol: 1,
        kind: "computer",
        authorised: true,
      });

      expect(logs).toStrictEqual(["tick 1", "tick 2", "tick 3"]);
      expect(dev.received).toContainEqual(expect.objectContaining({ _tag: "ProgramExited", ok: true }));
      expect(run.screen).toContain("ticker started");
    } finally {
      dev.close();
    }
  });

  it("restarts a running program when a new version is pushed", async () => {
    const dev = await devServer(build({ entry: ticker }).code, 2);

    try {
      const run = await runOnCraftOS(dev.agent, { http: true, tickMs: 5, seconds: 20 });

      const logs = dev.received.filter((m) => m._tag === "Log").map((m) => m.text);

      expect(run.ending).toBe("shut down");
      expect(logs).toStrictEqual(["tick 1", "tick 1", "tick 2", "tick 3"]);
    } finally {
      dev.close();
    }
  });
});
