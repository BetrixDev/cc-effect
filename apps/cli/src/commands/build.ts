import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { Bundler } from "../services/Bundler.ts";

/** `cc-effect build`: bundles the project to a single Lua file and reports its size. */
export const build = Command.make(
  "build",
  {
    project: Flag.Directory("project").pipe(Flag.withDefault(".")),
  },
  Effect.fn(function* ({ project }) {
    const result = yield* Bundler.use((bundler) => bundler.build(project));

    yield* Effect.log(`built ${result.outFile} (${result.code.length} bytes, hash ${result.hash})`);
  }, Effect.provide(Bundler.layer)),
).pipe(Command.withDescription("Bundle the project to a single Lua file for deployment."));
