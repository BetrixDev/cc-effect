import * as CliError from "effect/cli/CliError";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** A paste host refused the bundle, or could not be reached. */
export class UploadFailed extends Schema.TaggedError<UploadFailed, { readonly brand: unique symbol }>()(
  "UploadFailed",
  {
    host: Schema.String,
    reason: Schema.String,
  },
) {
  override get message() {
    return `upload to ${this.host} failed: ${this.reason}`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

/** An uploaded bundle, with the lines to type on a computer to run it or to install it as `startup.lua`. */
export interface Upload {
  readonly host: string;
  readonly url: string;
  readonly rawUrl: string;
  readonly run: string;
  readonly save: string;
}

const PASTEBIN_URL = /^https:\/\/pastebin\.com\/([A-Za-z0-9]+)$/;

const CATBOX_URL = /^https:\/\/files\.catbox\.moe\/[A-Za-z0-9]+\.[A-Za-z0-9]+$/;

const reasonOf = (body: string, fallback: string) => {
  const text = body.trim();

  return text === "" ? fallback : text.slice(0, 300);
};

/** Pastebin answers 200 with either the paste URL or `Bad API request, ...`. */
export const parsePastebinResponse = (body: string) => {
  const code = PASTEBIN_URL.exec(body.trim())?.[1];

  return code === undefined
    ? Effect.fail(new UploadFailed({ host: "pastebin", reason: reasonOf(body, "empty response") }))
    : Effect.succeed<Upload>({
        host: "pastebin",
        url: `https://pastebin.com/${code}`,
        rawUrl: `https://pastebin.com/raw/${code}`,
        run: `pastebin run ${code}`,
        save: `pastebin get ${code} startup.lua`,
      });
};

/** catbox answers 200 with the file's URL, which serves the bundle as is. */
export const parseCatboxResponse = (status: number, body: string) => {
  const url = body.trim();

  return status !== 200 || !CATBOX_URL.test(url)
    ? Effect.fail(
        new UploadFailed({ host: "catbox", reason: `HTTP ${status}: ${reasonOf(body, "empty response")}` }),
      )
    : Effect.succeed<Upload>({
        host: "catbox",
        url,
        rawUrl: url,
        run: `wget run ${url}`,
        save: `wget ${url} startup.lua`,
      });
};
