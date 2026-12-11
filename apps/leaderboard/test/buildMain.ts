import { join } from "node:path";
import { build } from "@cc-effect/toolchain";
import { hasJdk, prepareCraftOS } from "@cc-effect/toolchain/craftos";

/**
 * Before any test runs: builds the Leaderboard (compiling `effect` into its cache the first time)
 * and, with a JDK, prepares the headless CC: Tweaked computer.
 */
export default async function buildMain() {
  if (await hasJdk()) {
    build({ entry: join(import.meta.dirname, "..", "src", "main.ts") });

    await prepareCraftOS();
  }
}
