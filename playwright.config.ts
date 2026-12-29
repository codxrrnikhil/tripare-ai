import { defineConfig, devices } from "@playwright/test";
const customExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 30000,
  expect: { timeout: 12000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(customExecutable
      ? { launchOptions: { executablePath: customExecutable } }
      : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node --import tsx scripts/e2e-server.ts",
      url: "http://127.0.0.1:3101/api/health",
      timeout: 120000,
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
      env: { LOG_LEVEL: "warn" },
    },
    {
      command: "npm run dev:web",
      url: "http://127.0.0.1:5173",
      timeout: 30000,
      reuseExistingServer: false,
      env: { VITE_API_ORIGIN: "http://127.0.0.1:3101" },
    },
  ],
});
