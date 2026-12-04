import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./src/test/buildFixtures.ts"],
  },
  plugins: [
    {
      name: "lua-as-text",
      transform: (code, id) => (id.endsWith(".lua") ? `export default ${JSON.stringify(code)};` : undefined),
    },
  ],
});
