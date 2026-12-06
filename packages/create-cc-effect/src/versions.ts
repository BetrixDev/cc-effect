import manifest from "../package.json" with { type: "json" };

/** The `@cc-effect/*` packages are released in lockstep with this scaffolder. */
export const CC_EFFECT_RANGE = `^${manifest.version}`;

/** What a new project depends on. Third-party versions mirror the workspace catalog; a test keeps them equal. */
export const projectDependencies = {
  dependencies: {
    "@cc-effect/cc": CC_EFFECT_RANGE,
    effect: "4.2.0",
  },
  devDependencies: {
    "@cc-effect/cli": CC_EFFECT_RANGE,
    "@cc-effect/tsconfig": CC_EFFECT_RANGE,
    "@jackmacwindows/cc-types": "^1.0.1",
    "@jackmacwindows/craftos-types": "^1.1.3",
    "@typescript-to-lua/language-extensions": "^1.19.0",
    "lua-types": "^2.15.0",
    typescript: "6.0.2",
  },
} as const;
