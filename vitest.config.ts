import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
export default defineConfig({
  resolve: {
    alias: {
      "@staysync/contracts": resolve("packages/contracts/src/index.ts"),
      "@staysync/core": resolve("packages/core/src/index.ts"),
    },
  },
  esbuild: { jsx: "automatic" },
  test: {
    testTimeout: 25000,
    hookTimeout: 120000,
    fileParallelism: false,
    include: ["tests/{unit,integration,workflow}/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: [
        "packages/core/src/**/*.ts",
        "packages/contracts/src/**/*.ts",
        "apps/api/src/suppliers.ts",
      ],
      reporter: ["text", "html"],
    },
  },
});
