import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/server.ts", testTimeout: 20_000 } });
