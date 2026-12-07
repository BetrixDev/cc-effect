import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { build } from "@cc-effect/toolchain";
import { hasJdk, runOnCraftOS } from "@cc-effect/toolchain/craftos";

const installer = readFileSync(join(import.meta.dirname, "..", "install.lua"), "utf8");

describe.skipIf(!(await hasJdk()))("the Storage Brain installer", () => {
  const served = new Map<string, string>();

  const server = createServer((request, response) => {
    const url = request.url ?? "";

    if (url.startsWith("/moved/")) {
      response.writeHead(308, { Location: `${source}/${url.slice("/moved/".length)}` });

      response.end("Redirecting...");

      return;
    }

    const body = served.get(url);

    response.writeHead(body === undefined ? 404 : 200);

    response.end(body ?? "not found");
  });

  let source = "";

  beforeAll(async () => {
    served.set("/brain.lua", build({ entry: join(import.meta.dirname, "..", "src", "main.ts") }).code);

    served.set("/broken/brain.lua", "<!DOCTYPE html><title>Not Found</title>");

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();

    source = typeof address === "object" && address !== null ? `http://127.0.0.1:${address.port}` : "";
  });

  afterAll(() => {
    server.close();
  });

  it("downloads Storage Brain, adds it to startup and starts it", async () => {
    const run = await runOnCraftOS(installer, {
      peripherals: "brain",
      http: true,
      files: { "brain/config": `{ source = "${source}" }` },
      tickMs: 5,
      seconds: 30,
      ready: "(y/n)",
      until: "Cobblestone",
      events: [
        { at: 0, event: ["char", "n"] },
        { at: 0, event: ["key", 257, false] },
      ],
    });

    expect(run.ending, run.output).toBe("done");
    expect(run.output).toContain("Installed /brain/brain.lua");
    expect(run.output).toContain("Left /startup.lua alone");
    expect(run.output).toContain("Starting Storage Brain.");
    expect(run.monitor?.join("\n")).toContain("STORAGE BRAIN");
  });

  it("follows a redirect to where Storage Brain moved", async () => {
    const run = await runOnCraftOS(installer, {
      peripherals: "brain",
      http: true,
      files: { "brain/config": `{ source = "${source}/moved" }` },
      tickMs: 5,
      seconds: 30,
      ready: "(y/n)",
      until: "Cobblestone",
      events: [
        { at: 0, event: ["char", "n"] },
        { at: 0, event: ["key", 257, false] },
      ],
    });

    expect(run.ending, run.output).toBe("done");
    expect(run.output).toContain("Installed /brain/brain.lua");
  });

  it("refuses a download that isn't a Lua program", async () => {
    const run = await runOnCraftOS(installer, {
      peripherals: "brain",
      http: true,
      files: { "brain/config": `{ source = "${source}/broken" }` },
      tickMs: 5,
      seconds: 10,
    });

    expect(run.output).toContain("The download isn't a Lua program");
    expect(run.output).not.toContain("Installed");
  });
});
