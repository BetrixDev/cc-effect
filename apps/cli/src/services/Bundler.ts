import { createHash } from "node:crypto";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess } from "effect/process";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

/** TypeScriptToLua failed, or its bundle could not be read. */
export class BuildFailed extends Schema.TaggedError<BuildFailed, { readonly brand: unique symbol }>()(
  "BuildFailed",
  {
    project: Schema.String,
    cause: Schema.Defect(),
  },
) {}

/** One successful build: the single-file Lua bundle that is shipped to computers. */
export interface Bundle {
  readonly outFile: string;
  readonly code: string;
  readonly hash: string;
}

const hashOf = (code: string) => createHash("sha256").update(code).digest("hex").slice(0, 16);

/** Wraps TypeScriptToLua, shelling out to the project's own `tstl` so each project controls its versions. */
export class Bundler extends Context.Service<Bundler>()("cc-effect/Bundler", {
  make: Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner;

    const build = Effect.fn("Bundler.build")(function* (project: string) {
      const failed = (cause: unknown) => new BuildFailed({ project, cause });

      const exitCode = yield* spawner
        .exitCode(
          ChildProcess.make("bun", ["run", "tstl", "-p", "tsconfig.json"], {
            cwd: project,
            stdout: "inherit",
            stderr: "inherit",
          }),
        )
        .pipe(Effect.mapError(failed));

      if (exitCode !== 0) {
        return yield* failed(`tstl exited with ${exitCode}`);
      }

      const outFile = path.join(project, "dist", "main.lua");
      const code = yield* fs.readFileString(outFile).pipe(Effect.mapError(failed));

      return { outFile, code, hash: hashOf(code) } satisfies Bundle;
    }, Effect.scoped);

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
