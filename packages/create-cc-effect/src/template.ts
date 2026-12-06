import { projectDependencies } from "./versions.ts";

/** A valid npm package name from a directory name: lowercase, with anything else npm refuses turned into `-`. */
export const packageNameFor = (directory: string) => {
  const name = directory
    .toLowerCase()
    .replaceAll(/[^a-z0-9._~-]+/gu, "-")
    .replaceAll(/^[-._]+|-+$/gu, "");

  return name === "" ? "cc-effect-app" : name;
};

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const mainTs = `import { CcRuntime, Term } from "@cc-effect/cc";
import * as Effect from "effect/Effect";

const program = Effect.gen(function* () {
  const screen = yield* Term.Term;

  yield* screen.clear;

  yield* screen.print("Hello from Effect on CC: Tweaked!").pipe(screen.withColours({ text: "yellow" }));

  for (let tick = 1; tick <= 5; tick++) {
    yield* Effect.sleep("1 second");

    yield* Effect.log(\`tick \${tick}\`);
  }
});

CcRuntime.runMain(program);
`;

const gitignore = `node_modules
dist
# holds the relay session's dev token
.cc-effect
`;

/** Every file of a new project, by path relative to its directory. */
export const projectFiles = (name: string) =>
  ({
    "package.json": json({
      name,
      version: "0.0.0",
      private: true,
      type: "module",
      scripts: {
        dev: "cc-effect dev",
        build: "cc-effect build",
        typecheck: "tsc --noEmit",
      },
      ...projectDependencies,
    }),
    "tsconfig.json": json({
      extends: "@cc-effect/tsconfig/lua.json",
      compilerOptions: {
        noEmit: true,
        declaration: false,
        declarationMap: false,
        sourceMap: false,
        allowImportingTsExtensions: true,
      },
      include: ["src"],
    }),
    "src/main.ts": mainTs,
    ".gitignore": gitignore,
  }) as const;
