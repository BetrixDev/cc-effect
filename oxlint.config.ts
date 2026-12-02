import cloudflare from "@cloudflare/oxlint-config";
import { strict as effectStrict } from "@effect/tsgo/oxlint-presets";
import landminesAll from "@interfere/landmines/configs/all.json" with { type: "json" };
import { defineConfig } from "oxlint";

const landmines = {
  jsPlugins: landminesAll.jsPlugins,
  rules: Object.fromEntries(Object.keys(landminesAll.rules).map((rule) => [rule, "error" as const])),
};

export default defineConfig({
  extends: [cloudflare, effectStrict, landmines],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, "**/dist/**", "**/.alchemy/**", "**/.turbo/**", "spikes/**"],
  options: {
    typeAware: true,
    typeCheck: true,
  },
  rules: {
    "typescript/only-throw-error": "error",
    "typescript/no-explicit-any": "error",
    "typescript/explicit-module-boundary-types": "off",
    "typescript/strict-boolean-expressions": "error",
    "typescript/prefer-readonly": "error",
    "typescript/require-array-sort-compare": "error",
    "no-console": "error",
    "effecttsgo/unstable-api-usage": "off",
    "import/no-namespace": "off",
  },
  overrides: [
    {
      files: ["packages/runtime/src/internal/**"],
      rules: { "typescript/no-unsafe-type-assertion": "off", "quality/no-unknown-returns": "off" },
    },
    {
      files: ["packages/runtime/**", "packages/cc/**", "examples/**"],
      env: { builtin: true, browser: false, node: false },
    },
    {
      files: ["**/alchemy.run.ts"],
      rules: { "no-console": "off" },
    },
  ],
});
