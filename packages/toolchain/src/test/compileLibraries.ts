import { join } from "node:path";
import { build } from "../build.ts";
import { hasJdk, prepareCraftOS } from "../craftos.ts";

/**
 * Before any test runs: compiles `effect` and `@cc-effect/cc` for the fixtures, and, with a JDK,
 * downloads CC: Tweaked's core library and compiles the headless runner.
 */
export default async function compileLibraries() {
  build({ entry: join(import.meta.dirname, "..", "..", "fixtures", "scorecard.ts") });

  if (await hasJdk()) {
    await prepareCraftOS();
  }
}
