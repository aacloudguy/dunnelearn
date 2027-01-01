import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["core/test/**/*.test.ts", "app/test/**/*.test.ts", "tools/test/**/*.test.ts"],
    environment: "node",
    testTimeout: process.env.CI ? 30_000 : 5_000, // GitHub's Windows machines can be very slow
  },
});
