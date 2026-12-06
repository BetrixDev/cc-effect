import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { parseCatboxResponse, parsePastebinResponse, UploadFailed } from "./PasteResponse.ts";

/** Where to upload: Pastebin (needs an API dev key; computers use `pastebin run`), or catbox.moe (no key; `wget run`). */
export type PasteTarget = Data.TaggedEnum<{
  Pastebin: { readonly key: Redacted.Redacted<string>; readonly name: string };
  Catbox: { readonly name: string };
}>;

export const PasteTarget = Data.taggedEnum<PasteTarget>();

const PASTEBIN_MAX_BYTES = 512 * 1024;

const kib = (bytes: number) => `${Math.ceil(bytes / 1024)} KiB`;

/** Uploads a built bundle to a paste site, so computers can fetch it with CC's own `pastebin` or `wget`. */
export class PasteHost extends Context.Service<PasteHost>()("cc-effect/PasteHost", {
  make: Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;

    const send = (host: string, request: HttpClientRequest.HttpClientRequest) =>
      http.execute(request).pipe(
        Effect.flatMap((response) =>
          Effect.map(response.text, (text) => ({ status: response.status, text })),
        ),
        Effect.mapError((cause) => new UploadFailed({ host, reason: cause.message })),
      );

    const upload = Effect.fn("PasteHost.upload")(function* (code: string, target: PasteTarget) {
      if (target._tag === "Catbox") {
        const form = new FormData();

        form.set("reqtype", "fileupload");

        form.set("fileToUpload", new Blob([code], { type: "text/plain" }), `${target.name}.lua`);

        const response = yield* send(
          "catbox",
          HttpClientRequest.post("https://catbox.moe/user/api.php").pipe(
            HttpClientRequest.bodyFormData(form),
          ),
        );

        return yield* parseCatboxResponse(response.status, response.text);
      }

      const bytes = new TextEncoder().encode(code).length;

      if (bytes > PASTEBIN_MAX_BYTES) {
        return yield* new UploadFailed({
          host: "pastebin",
          reason: `the bundle is ${kib(bytes)}, over Pastebin's ${kib(PASTEBIN_MAX_BYTES)} limit for free accounts (try --upload catbox)`,
        });
      }

      const response = yield* send(
        "pastebin",
        HttpClientRequest.post("https://pastebin.com/api/api_post.php").pipe(
          HttpClientRequest.bodyUrlParams({
            api_dev_key: Redacted.value(target.key),
            api_option: "paste",
            api_paste_code: code,
            api_paste_private: "1",
            api_paste_expire_date: "N",
            api_paste_format: "lua",
            api_paste_name: target.name,
          }),
        ),
      );

      return yield* parsePastebinResponse(response.text);
    });

    return { upload } as const;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
