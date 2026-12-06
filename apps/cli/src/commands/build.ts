import * as CliError from "effect/cli/CliError";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { Bundler } from "../services/Bundler.ts";
import { PasteHost, PasteTarget } from "../services/PasteHost.ts";

/** `--upload pastebin` was asked for, but there is no API dev key to upload with. */
export class MissingPastebinKey extends Schema.TaggedError<
  MissingPastebinKey,
  { readonly brand: unique symbol }
>()("MissingPastebinKey", {}) {
  override get message() {
    return "--upload pastebin needs an API dev key: set PASTEBIN_API_KEY or pass --pastebin-key (https://pastebin.com/doc_api)";
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

type UploadChoice = "auto" | "pastebin" | "catbox";

const targetOf = (choice: UploadChoice, key: Option.Option<Redacted.Redacted<string>>, name: string) => {
  if (choice === "catbox" || (choice === "auto" && Option.isNone(key))) {
    return Effect.succeed(PasteTarget.Catbox({ name }));
  }

  return Option.match(key, {
    onNone: () => Effect.fail(new MissingPastebinKey()),
    onSome: (value) => Effect.succeed(PasteTarget.Pastebin({ key: value, name })),
  });
};

const upload = Effect.fn("upload")(function* (
  code: string,
  choice: UploadChoice,
  flagKey: Option.Option<Redacted.Redacted<string>>,
  name: string,
) {
  const envKey = yield* Config.option(Config.Redacted("PASTEBIN_API_KEY")).pipe(Effect.orDie);
  const key = Option.orElse(flagKey, () => envKey);
  const target = yield* targetOf(choice, key, name);
  const uploaded = yield* PasteHost.use((host) => host.upload(code, target));

  yield* Console.log(
    [
      `uploaded to ${uploaded.host}: ${uploaded.url}`,
      "",
      "On the computer, run:",
      "",
      `  ${uploaded.run}`,
      "",
      "Or install it to run on every boot:",
      "",
      `  ${uploaded.save}`,
      "",
    ].join("\n"),
  );
});

/** `cc-effect build`: bundles the project to a single Lua file, and optionally uploads it to a paste site. */
export const build = Command.make(
  "build",
  {
    project: Flag.Directory("project").pipe(Flag.withDefault(".")),
    upload: Flag.Literals("upload", ["auto", "pastebin", "catbox"]).pipe(
      Flag.withDescription(
        "Upload the bundle for `pastebin run` / `wget run`. auto: Pastebin when there is a key, else catbox.moe.",
      ),
      Flag.optional,
    ),
    pastebinKey: Flag.Redacted("pastebin-key").pipe(
      Flag.withDescription("Pastebin API dev key. Default: the PASTEBIN_API_KEY environment variable."),
      Flag.optional,
    ),
  },
  Effect.fn(
    function* ({ project, upload: choice, pastebinKey }) {
      const path = yield* Path.Path;
      const result = yield* Bundler.use((bundler) => bundler.build(project));

      yield* Effect.log(`built ${result.outFile} (${result.code.length} bytes, hash ${result.hash})`);

      if (Option.isSome(choice)) {
        yield* upload(result.code, choice.value, pastebinKey, path.basename(path.resolve(project)));
      }
    },
    Effect.provide([Bundler.layer, PasteHost.layer]),
  ),
).pipe(Command.withDescription("Bundle the project to a single Lua file for deployment."));
