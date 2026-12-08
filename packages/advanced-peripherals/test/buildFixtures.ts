import { join } from "node:path";
import { build } from "@cc-effect/toolchain";
import { hasJdk, prepareCraftOS } from "@cc-effect/toolchain/craftos";

/**
 * Before any test runs: builds the fixture programs (compiling `effect` into its cache the first
 * time) and, with a JDK, prepares the headless CC: Tweaked computer.
 */
export default async function buildFixtures() {
  if (await hasJdk()) {
    build({ entry: join(import.meta.dirname, "..", "fixtures", "advanced.ts") });

    build({ entry: join(import.meta.dirname, "..", "fixtures", "automata.ts") });

    build({ entry: join(import.meta.dirname, "..", "fixtures", "ap08.ts") });

    await prepareCraftOS();
  }
}
