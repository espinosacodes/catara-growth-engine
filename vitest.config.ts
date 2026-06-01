import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.spec.ts"],
    environment: "node",
    globals: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    pool: "forks",
    passWithNoTests: true,
    setupFiles: ["./tests/setup.ts"]
  }
});
