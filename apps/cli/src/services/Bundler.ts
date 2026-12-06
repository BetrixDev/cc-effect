import { createHash } from "node:crypto";

import * as CliError from "effect/cli/CliError";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Toolchain from "@cc-effect/toolchain";

/** The program did not compile, or its bundle could not be written. */
export class BuildFailed extends Schema.TaggedError<BuildFailed, { readonly brand: unique symbol }>()(
  "BuildFailed",
  {
    project: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return `build failed in ${this.project}: ${this.cause instanceof Error ? this.cause.message : String(this.cause)}`;
  }

  override get [CliError.userMessage]() {
    return this.message;
  }
}

/** One successful build: the single-file Lua bundle that is shipped to computers. */
export interface Bundle {
  readonly outFile: string;
  readonly code: string;
  readonly hash: string;
}

const hashOf = (code: string) => createHash("sha256").update(code).digest("hex").slice(0, 16);

/** Builds a project's `src/main.ts` with @cc-effect/toolchain into `dist/main.lua`, one file for the computer. */
export class Bundler extends Context.Service<Bundler>()("cc-effect/Bundler", {
  make: Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const build = Effect.fn("Bundler.build")(function* (project: string) {
      const failed = (cause: unknown) => new BuildFailed({ project, cause });

      const built = yield* Effect.try({
        try: () => Toolchain.build({ entry: path.join(project, "src", "main.ts") }),
        catch: failed,
      });

      for (const warning of built.warnings) {
        yield* Effect.logWarning(warning.text);
      }

      const outFile = path.join(project, "dist", "main.lua");

      yield* fs.makeDirectory(path.dirname(outFile), { recursive: true }).pipe(Effect.mapError(failed));

      yield* fs.writeFileString(outFile, built.code).pipe(Effect.mapError(failed));

      return { outFile, code: built.code, hash: hashOf(built.code) } satisfies Bundle;
    });

    const watch = (project: string) =>
      Stream.concat(
        Stream.make("initial"),
        fs.watch(path.join(project, "src"), { recursive: true }).pipe(
          Stream.debounce("150 millis"),
          Stream.map(() => "change"),
        ),
      ).pipe(
        Stream.mapEffect(() =>
          build(project).pipe(
            Effect.map((bundle) => [bundle]),
            Effect.catchTag("BuildFailed", (error) =>
              Effect.logError("build failed", error.cause).pipe(Effect.as([])),
            ),
          ),
        ),
        Stream.flatMap(Stream.fromIterable),
      );

    return { build, watch } as const;
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
