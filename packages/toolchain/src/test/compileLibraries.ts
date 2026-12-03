import { join } from "node:path";
import { build } from "../build.ts";

/** Compiles `effect` and `@cc-effect/cc` for the fixtures once, before any test runs. */
export default function compileLibraries() {
  build({ entry: join(import.meta.dirname, "..", "..", "fixtures", "scorecard.ts") });
}
