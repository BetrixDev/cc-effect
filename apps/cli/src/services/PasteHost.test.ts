import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { PasteHost, PasteTarget } from "./PasteHost.ts";
import { parseCatboxResponse, parsePastebinResponse } from "./PasteResponse.ts";

interface Sent {
  readonly url: string;
  readonly params: URLSearchParams;
  readonly form: FormData | undefined;
}

const stubHost = (status: number, body: string, sent: Array<Sent>) =>
  PasteHost.layer.pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          const raw = request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";

          const form = request.body._tag === "FormData" ? request.body.formData : undefined;

          sent.push({ url: url.toString(), params: new URLSearchParams(raw), form });

          return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status })));
        }),
      ),
    ),
  );

const pastebin = PasteTarget.Pastebin({ key: Redacted.make("dev-key"), name: "hello" });

describe("parsePastebinResponse", () => {
  it.effect("reads the paste code from the URL", () =>
    Effect.gen(function* () {
      const upload = yield* parsePastebinResponse("https://pastebin.com/AbC123\n");

      expect(upload).toEqual({
        host: "pastebin",
        url: "https://pastebin.com/AbC123",
        rawUrl: "https://pastebin.com/raw/AbC123",
        run: "pastebin run AbC123",
        save: "pastebin get AbC123 startup.lua",
      });
    }),
  );

  it.effect("fails with Pastebin's error text", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(parsePastebinResponse("Bad API request, invalid api_dev_key"));

      expect(error.reason).toBe("Bad API request, invalid api_dev_key");
    }),
  );
});

describe("parseCatboxResponse", () => {
  it.effect("runs the file's URL directly", () =>
    Effect.gen(function* () {
      const upload = yield* parseCatboxResponse(200, "https://files.catbox.moe/12lqmy.lua\n");

      expect(upload.rawUrl).toBe("https://files.catbox.moe/12lqmy.lua");
      expect(upload.run).toBe("wget run https://files.catbox.moe/12lqmy.lua");
      expect(upload.save).toBe("wget https://files.catbox.moe/12lqmy.lua startup.lua");
    }),
  );

  it.effect("fails on an error status or an error body", () =>
    Effect.gen(function* () {
      const status = yield* Effect.flip(parseCatboxResponse(412, "No file uploaded"));
      const body = yield* Effect.flip(parseCatboxResponse(200, "File type not allowed"));

      expect(status.reason).toBe("HTTP 412: No file uploaded");
      expect(body.reason).toBe("HTTP 200: File type not allowed");
    }),
  );
});

describe("PasteHost", () => {
  it.effect("posts an unlisted, never-expiring Lua paste to Pastebin", () => {
    const sent: Array<Sent> = [];

    return Effect.gen(function* () {
      const upload = yield* PasteHost.use((host) => host.upload("print('hi')", pastebin));

      expect(upload.run).toBe("pastebin run AbC123");
      expect(sent).toHaveLength(1);
      expect(sent[0]?.url).toBe("https://pastebin.com/api/api_post.php");

      expect(Object.fromEntries(sent[0]?.params ?? [])).toEqual({
        api_dev_key: "dev-key",
        api_option: "paste",
        api_paste_code: "print('hi')",
        api_paste_private: "1",
        api_paste_expire_date: "N",
        api_paste_format: "lua",
        api_paste_name: "hello",
      });
    }).pipe(Effect.provide(stubHost(200, "https://pastebin.com/AbC123", sent)));
  });

  it.effect("refuses a bundle over Pastebin's 512 KiB limit without sending it", () => {
    const sent: Array<Sent> = [];

    return Effect.gen(function* () {
      const error = yield* Effect.flip(
        PasteHost.use((host) => host.upload("x".repeat(600 * 1024), pastebin)),
      );

      expect(error.reason).toContain("over Pastebin's 512 KiB limit");
      expect(sent).toHaveLength(0);
    }).pipe(Effect.provide(stubHost(200, "https://pastebin.com/AbC123", sent)));
  });

  it.effect("uploads the bundle to catbox as <project>.lua", () => {
    const sent: Array<Sent> = [];

    return Effect.gen(function* () {
      const upload = yield* PasteHost.use((host) =>
        host.upload("print('hi')", PasteTarget.Catbox({ name: "hello" })),
      );

      const multipart = yield* Effect.promise(() => new Response(sent[0]?.form).text());

      expect(upload.url).toBe("https://files.catbox.moe/12lqmy.lua");

      expect(sent[0]?.url).toBe("https://catbox.moe/user/api.php");

      expect(sent[0]?.form?.get("reqtype")).toBe("fileupload");

      expect(multipart).toContain('name="fileToUpload"; filename="hello.lua"');

      expect(multipart).toContain("print('hi')");
    }).pipe(Effect.provide(stubHost(200, "https://files.catbox.moe/12lqmy.lua", sent)));
  });
});
