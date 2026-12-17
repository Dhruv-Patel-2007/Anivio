import { defineConfig } from "@playwright/test";
export default defineConfig({
  workers: 2,
  expect: { timeout: 20000 },
  testDir: "./e2e",
  timeout: 120000,
  use: { baseURL: "http://127.0.0.1:3000", channel: "chrome" },
  webServer: {
    command: "pnpm dev -H 127.0.0.1",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
    timeout: 120000,
  },
});
