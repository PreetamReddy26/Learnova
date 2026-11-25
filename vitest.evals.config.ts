import path from "node:path"
import { config } from "dotenv"
import { defineConfig } from "vitest/config"

// Evals call the REAL model, so they are slower, cost a little, and are slightly
// non-deterministic. They live apart from `npm test` and run nightly / on demand.
config({ path: path.resolve(__dirname, ".env.local"), quiet: true })

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    include: ["evals/**/*.eval.ts"],
    environment: "node",
    testTimeout: 90_000,
    hookTimeout: 90_000,
    // Sequential: keeps us inside the provider's per-minute rate limit.
    fileParallelism: false,
    sequence: { concurrent: false },
    retry: 1,
  },
})
