// Runs .work/bundle.lua on Cobalt, the Lua VM inside CC: Tweaked, with cobalt/ccbios.lua standing
// in for the parts of CC's bios (package/require, os, bit32) a program would see in game.
// Needs a JDK (java + javac on PATH, or JAVA_HOME). Downloads the Cobalt jar on first run.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const COBALT_VERSION = "0.9.10";
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const work = join(root, ".work");
const jar = join(work, `cobalt-${COBALT_VERSION}.jar`);
const classes = join(work, "cobalt-classes");
const bin = (tool) => (process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", tool) : tool);

mkdirSync(work, { recursive: true });
if (!existsSync(jar)) {
  const url = `https://maven.squiddev.cc/cc/tweaked/cobalt/${COBALT_VERSION}/cobalt-${COBALT_VERSION}.jar`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url}: ${response.status}`);
  writeFileSync(jar, Buffer.from(await response.arrayBuffer()));
  console.log(`[cobalt] downloaded ${url}`);
}

const runner = join(root, "cobalt", "Runner.java");
const compiled = join(classes, "Runner.class");
if (!existsSync(compiled) || statSync(compiled).mtimeMs < statSync(runner).mtimeMs) {
  execFileSync(bin("javac"), ["-cp", jar, "-d", classes, runner], { stdio: "inherit" });
}

const sep = process.platform === "win32" ? ";" : ":";
const bundle = process.argv[2] ?? join(work, "bundle.lua");
execFileSync(bin("java"), ["-Xss16m", "-cp", `${jar}${sep}${classes}`, "Runner", join(root, "cobalt", "ccbios.lua"), bundle], {
  stdio: "inherit",
});
