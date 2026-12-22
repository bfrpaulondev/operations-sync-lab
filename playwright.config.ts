import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_URL ?? "http://127.0.0.1:3100",
    launchOptions: { executablePath: process.env.CHROMIUM_EXECUTABLE },
  },
  webServer: process.env.E2E_URL
    ? undefined
    : {
        command: "node server/index.ts",
        url: "http://127.0.0.1:3100/healthz",
        reuseExistingServer: false,
        env: { PORT: "3100", DB_PATH: ":memory:", COOKIE_SECURE: "false" },
      },
});
