import { defineConfig, devices } from "@playwright/test"
import {
  APP_PORT,
  BASE_URL,
  FAKE_AI_PORT,
  FAKE_AI_URL,
  SUPABASE_KEY,
  SUPABASE_URL,
  assertSafeTestEnvironment,
} from "./tests/support/env"

// Fail fast, before anything is built, if this could hit production.
assertSafeTestEnvironment()

const isCI = !!process.env.CI
const allBrowsers = !!process.env.E2E_ALL_BROWSERS

export default defineConfig({
  testDir: "./tests",
  testMatch: ["**/*.spec.ts", "**/auth.setup.ts"],
  // One worker: all tests share one database and the fake AI's mode switch.
  // Parallelism would need per-worker data; correctness beats speed at this size.
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
    },
    {
      // Mobile-first is a project standard, so the critical flows run on a phone viewport too.
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      dependencies: ["setup"],
      grep: /@smoke/,
      testIgnore: /auth\.setup\.ts/,
    },
    ...(allBrowsers
      ? [
          {
            name: "firefox",
            use: { ...devices["Desktop Firefox"] },
            dependencies: ["setup"],
            testIgnore: /auth\.setup\.ts/,
          },
          {
            name: "webkit",
            use: { ...devices["Desktop Safari"] },
            dependencies: ["setup"],
            testIgnore: /auth\.setup\.ts/,
          },
        ]
      : []),
  ],
  webServer: [
    {
      // Stands in for Gemini; see tests/mocks/fake-gemini.mjs for why.
      command: "node tests/mocks/fake-gemini.mjs",
      url: `${FAKE_AI_URL}/__health`,
      env: { FAKE_AI_PORT: String(FAKE_AI_PORT) },
      reuseExistingServer: !isCI,
      timeout: 15_000,
    },
    {
      // A production build, not `next dev`: it is what ships, it is faster to
      // drive, and a separate dist dir means it never collides with `npm run dev`.
      // NEXT_PUBLIC_* values are inlined at build time, hence the env here.
      command: `npm run build && npm run start -- -p ${APP_PORT} -H 127.0.0.1`,
      url: `${BASE_URL}/api/health`,
      reuseExistingServer: !isCI,
      timeout: 300_000,
      env: {
        NEXT_DIST_DIR: ".next-e2e",
        NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
        GEMINI_API_KEY: "fake-key-for-tests",
        GEMINI_BASE_URL: `${FAKE_AI_URL}/v1/`,
        GEMINI_MODEL: "fake-gemini",
      },
    },
  ],
})
