#!/usr/bin/env bun
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as Argument from "effect/cli/Argument";
import * as CliError from "effect/cli/CliError";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import manifest from "../package.json" with { type: "json" };
import { packageNameFor, projectFiles } from "./template.ts";

/** The target directory already has files in it; the scaffold never overwrites anything. */
export class DirectoryNotEmpty extends Schema.TaggedError<
  DirectoryNotEmpty,
  { readonly brand: unique symbol }
>()("DirectoryNotEmpty", { directory: Schema.String }) {
  override get message() {
    return `${this.directory} is not empty; pick a new directory name`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

const IGNORED_ENTRIES = new Set([".git"]);

const install = Effect.fn("install")(function* (directory: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  yield* Console.log("\nInstalling dependencies with bun install...\n");

  const exitCode = yield* spawner
    .exitCode(ChildProcess.make("bun", ["install"], { cwd: directory, stdout: "inherit", stderr: "inherit" }))
    .pipe(Effect.orElseSucceed(() => ChildProcessSpawner.ExitCode(1)));

  return exitCode === ChildProcessSpawner.ExitCode(0);
});

const create = Command.make(
  "create-cc-effect",
  {
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Where to create the project; its name becomes the package name."),
      Argument.withDefault("cc-effect-app"),
    ),
    skipInstall: Flag.Boolean("skip-install").pipe(
      Flag.withDescription("Write the files but do not run bun install."),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* ({ directory, skipInstall }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(directory);

    const existing = (yield* fs.exists(root)) ? yield* fs.readDirectory(root) : [];

    if (existing.some((entry) => !IGNORED_ENTRIES.has(entry))) {
      return yield* new DirectoryNotEmpty({ directory });
    }

    const files = projectFiles(packageNameFor(path.basename(root)));

    for (const [file, content] of Object.entries(files)) {
      const target = path.join(root, file);

      yield* fs.makeDirectory(path.dirname(target), { recursive: true });

      yield* fs.writeFileString(target, content);
    }

    yield* Console.log(`Created a cc-effect project in ${root}`);

    const installed = skipInstall ? false : yield* install(root);
    const relative = path.relative(process.cwd(), root);
    const cd = relative.includes(" ") ? `"${relative}"` : relative;

    if (!skipInstall && !installed) {
      yield* Console.error(
        "\nbun install failed (see above); the project files are written, so fix it and run it again.",
      );
    }

    yield* Console.log(
      [
        "",
        "Next:",
        "",
        ...(cd === "" ? [] : [`  cd ${cd}`]),
        ...(installed ? [] : ["  bun install"]),
        "  bun run dev",
        "",
        "`bun run dev` prints a `wget run ...` command: type it on a computer in Minecraft, and every save",
        "of src/main.ts runs there.",
        "",
      ].join("\n"),
    );
  }),
).pipe(Command.withDescription("Create a cc-effect project: TypeScript and Effect on CC: Tweaked."));

create.pipe(
  Command.run({ version: manifest.version }),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain,
);
