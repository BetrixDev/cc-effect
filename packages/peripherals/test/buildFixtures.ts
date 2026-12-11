import { join } from "node:path";
import { build } from "@cc-effect/toolchain";
import { hasJdk, prepareCraftOS } from "@cc-effect/toolchain/craftos";

/** Before any test runs: builds the fixture program and, with a JDK, prepares the headless computer. */
export default async function buildFixtures() {
  if (await hasJdk()) {
    build({ entry: join(import.meta.dirname, "..", "fixtures", "peripherals.ts") });

    await prepareCraftOS();
  }
}
