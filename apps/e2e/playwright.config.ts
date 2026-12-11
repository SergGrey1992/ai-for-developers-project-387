import { defineConfig, devices } from "@playwright/test";

const apiPort = 3100;
const webPort = 5180;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @call-calendar/api exec tsx src/server.ts",
      cwd: "../..",
      env: { HOST: "127.0.0.1", PORT: String(apiPort) },
      url: `http://127.0.0.1:${apiPort}/health`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm --filter @call-calendar/web exec vite --host 127.0.0.1 --port ${webPort} --strictPort`,
      cwd: "../..",
      env: { API_PROXY_TARGET: `http://127.0.0.1:${apiPort}` },
      url: `http://127.0.0.1:${webPort}/`,
      reuseExistingServer: false,
    },
  ],
});
