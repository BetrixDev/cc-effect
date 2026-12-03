// Compiles real `effect` (from its TS source) plus one program in programs/ to a single Lua bundle.
// usage: node scripts/build.mjs [program]   (default: scorecard) -> .work/bundle.lua
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const work = join(root, ".work");
const program = process.argv[2] ?? "scorecard";

const effectSrc = join(dirname(require.resolve("effect/package.json")), "src");
const effectVersion = JSON.parse(readFileSync(require.resolve("effect/package.json"), "utf8")).version;
const tstl = join(dirname(require.resolve("typescript-to-lua/package.json")), "dist/tstl.js");

// 1. Fresh copy of effect's source, then source-level rewrites the TS transformer can't do.
const effectDir = join(work, "effect");
const stamp = join(work, "effect.version");
if (!existsSync(stamp) || readFileSync(stamp, "utf8") !== effectVersion) {
  rmSync(effectDir, { recursive: true, force: true });
  cpSync(effectSrc, effectDir, { recursive: true });
  execFileSync(process.execPath, [join(root, "scripts/prepass.cjs"), effectDir], { stdio: "inherit" });
  writeFileSync(stamp, effectVersion);
  console.log(`[build] prepared effect ${effectVersion} source`);
}

// 2. Program, platform layer, injected events (for the harness), tsconfig.
writeFileSync(join(work, "main.ts"), readFileSync(join(root, "programs", `${program}.ts`), "utf8"));
rmSync(join(work, "platform"), { recursive: true, force: true });
cpSync(join(root, "platform"), join(work, "platform"), { recursive: true });
const events = join(root, "programs", `${program}.events.lua`);
rmSync(join(work, "events.lua"), { force: true });
if (existsSync(events)) cpSync(events, join(work, "events.lua"));
const tsconfig = {
  compilerOptions: {
    target: "ESNext", module: "ESNext", moduleResolution: "bundler", lib: ["ESNext"],
    strict: true, allowImportingTsExtensions: true, noEmit: false, skipLibCheck: true,
    types: ["@typescript-to-lua/language-extensions"], outDir: "out", rootDir: ".", exactOptionalPropertyTypes: true,
    plugins: [{ transform: join(root, "scripts/transform.cjs") }],
  },
  files: ["main.ts"],
  tstl: {
    luaTarget: "5.2", noHeader: true, luaLibImport: "require-minimal",
    luaPlugins: [{ name: "@cc-effect/tstl-plugin" }],
  },
};
mkdirSync(work, { recursive: true });
writeFileSync(join(work, "tsconfig.json"), JSON.stringify(tsconfig, null, 2));

// 3. TSTL. It reports diagnostics for every file in the type-level program (most are never
// executed), so they go to .work/diagnostics.txt instead of failing the build.
rmSync(join(work, "out"), { recursive: true, force: true });
let diagnostics = "";
try {
  diagnostics = execFileSync(process.execPath, [tstl, "-p", join(work, "tsconfig.json")], { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (error) {
  diagnostics = `${error.stdout ?? ""}${error.stderr ?? ""}`;
  if (!existsSync(join(work, "out", "main.lua"))) {
    console.error(diagnostics);
    throw new Error("tstl produced no output");
  }
}
writeFileSync(join(work, "diagnostics.txt"), diagnostics);
const stats = diagnostics.split("\n").find((l) => l.startsWith("[transform]"));
if (stats) console.log(stats);

// 4. Bundle.
execFileSync(process.execPath, [join(root, "scripts/bundle.cjs")], { stdio: "inherit" });

const tooManyLocals = readdirSync(join(work, "out", "effect"), { recursive: true })
  .filter((f) => f.endsWith(".lua") && statSync(join(work, "out", "effect", f)).isFile())
  .filter((f) => readFileSync(join(work, "out", "effect", f), "utf8").split("\n").filter((l) => l.startsWith("local ")).length > 190);
if (tooManyLocals.length) console.warn(`[build] WARNING: near Lua's 200-local limit: ${tooManyLocals.join(", ")}`);
