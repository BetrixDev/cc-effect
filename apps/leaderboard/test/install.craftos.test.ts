import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const installer = readFileSync(join(import.meta.dirname, "..", "install.lua"), "utf8");

describe.skipIf(!(await hasJdk()))("the Leaderboard installer", () => {
  const served = new Map<string, string>();

  const server = createServer((request, response) => {
    const body = served.get(request.url ?? "");

    response.writeHead(body === undefined ? 404 : 200);

    response.end(body ?? "not found");
  });

  let source = "";

  beforeAll(async () => {
    served.set("/leaderboard.lua", build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code);

    served.set("/broken/leaderboard.lua", "<!DOCTYPE html><title>Not Found</title>");

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    source = typeof address === "object" && address !== null ? `http://127.0.0.1:${address.port}` : "";
  });

  afterAll(() => {
    server.close();
  });

  it("downloads the Leaderboard, adds it to startup and starts it", async () => {
    const run = await runOnCraftOS(installer, {
      peripherals: "cceffect",
      http: true,
      files: { "leaderboard/config": `{ source = "${source}" }` },
      tickMs: 5,
      seconds: 30,
      ready: "(y/n)",
      until: "1h 0m",
      events: [
        { at: 0, event: ["char", "n"] },
        { at: 0, event: ["key", 257, false] },
      ],
    });

    expect(run.ending, run.output).toBe("done");
    expect(run.output).toContain("Installed /leaderboard/leaderboard.lua");
    expect(run.output).toContain("Left /startup.lua alone");
    expect(run.output).toContain("Starting the Leaderboard.");
    expect(run.monitor?.join("\n")).toContain("Play time");
  });

  it("refuses a download that isn't a Lua program", async () => {
    const run = await runOnCraftOS(installer, {
      peripherals: "cceffect",
      http: true,
      files: { "leaderboard/config": `{ source = "${source}/broken" }` },
      tickMs: 5,
      seconds: 10,
    });

    expect(run.output).toContain("The download isn't a Lua program");
  });
});
